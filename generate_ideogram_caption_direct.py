#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import math
import re
import sys
import time
from pathlib import Path
from typing import Any

from PIL import Image


DEFAULT_MODEL = "gemma-4-26b-a4b-it"
DEFAULT_PROMPT = Path(__file__).parent / "prompts" / "ideogram_reference_caption.md"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Generate Ideogram 4 structured caption JSON directly from a reference image with Google GenAI."
    )
    parser.add_argument("image", type=Path, help="Reference image to analyze.")
    parser.add_argument("--model", default=DEFAULT_MODEL, help=f"Google GenAI model id. Default: {DEFAULT_MODEL}")
    parser.add_argument("--prompt", type=Path, default=DEFAULT_PROMPT, help="Prompt template path.")
    parser.add_argument("--aspect-ratio", default="auto", help="W:H aspect ratio, or auto from image dimensions.")
    parser.add_argument("--temperature", type=float, default=0.0, help="Sampling temperature.")
    parser.add_argument(
        "--thinking-level",
        default="minimal",
        help="Thinking level passed to Google GenAI: minimal, low, medium, high, or unspecified.",
    )
    parser.add_argument("--out", type=Path, help="Parsed Ideogram caption JSON output path.")
    parser.add_argument("--raw-out", type=Path, help="Raw final model content output path.")
    parser.add_argument("--minified", action="store_true", help="Write parsed output as single-line minified JSON.")
    return parser.parse_args()


def image_size(image_path: Path) -> tuple[int, int]:
    with Image.open(image_path) as img:
        return img.size


def infer_aspect_ratio(value: str, width: int, height: int) -> str:
    if value != "auto":
        return value
    divisor = math.gcd(width, height)
    return f"{width // divisor}:{height // divisor}"


def render_prompt(template_path: Path, aspect_ratio: str) -> str:
    template = template_path.read_text(encoding="utf-8")
    prompt = template.replace("{{aspect_ratio}}", aspect_ratio)
    prompt = prompt.replace(
        "{{bbox_json}}",
        "No prior bbox JSON is available. Analyze the reference image directly and emit the Ideogram JSON contract.",
    )
    return prompt


def image_mime_type(image_path: Path) -> str:
    suffix = image_path.suffix.lower()
    mime_type = {
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
    }.get(suffix)
    if not mime_type:
        raise ValueError(f"Unsupported image extension for MIME detection: {image_path.suffix}")
    return mime_type


def normalize_thinking_level(value: str) -> str:
    aliases = {
        "minimum": "MINIMAL",
        "minimal": "MINIMAL",
        "low": "LOW",
        "medium": "MEDIUM",
        "high": "HIGH",
        "unspecified": "THINKING_LEVEL_UNSPECIFIED",
    }
    normalized = aliases.get(value.strip().lower(), value.strip().upper())
    valid = {"MINIMAL", "LOW", "MEDIUM", "HIGH", "THINKING_LEVEL_UNSPECIFIED"}
    if normalized not in valid:
        raise ValueError(f"Unsupported thinking level {value!r}.")
    return normalized


def call_model(model: str, prompt: str, image_path: Path, temperature: float, thinking_level: str) -> str:
    try:
        from google import genai
        from google.genai import types
    except ModuleNotFoundError as exc:
        raise RuntimeError("Missing dependency google-genai. Run: python -m pip install -r requirements.txt") from exc

    client = genai.Client()
    image_file = client.files.upload(file=str(image_path), config={"mime_type": image_mime_type(image_path)})
    response = client.models.generate_content(
        model=model,
        contents=[image_file, prompt],
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            temperature=temperature,
            thinking_config=types.ThinkingConfig(
                thinking_level=normalize_thinking_level(thinking_level)
            ),
        ),
    )
    return response.text or ""


def extract_json(text: str) -> Any:
    cleaned = text.strip()
    fenced = re.match(r"^```(?:json)?\s*(.*?)\s*```$", cleaned, flags=re.DOTALL)
    if fenced:
        cleaned = fenced.group(1).strip()
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start == -1 or end == -1 or end <= start:
            raise
        return json.loads(cleaned[start : end + 1])


def validate_caption(data: Any) -> None:
    if not isinstance(data, dict):
        raise ValueError("Top-level caption must be an object.")
    allowed_keys = {"high_level_description", "style_description", "compositional_deconstruction"}
    unknown_keys = [key for key in data if key not in allowed_keys]
    if unknown_keys:
        raise ValueError(f"Unknown top-level keys: {unknown_keys}")
    expected_keys = ["high_level_description", "compositional_deconstruction"]
    for key in expected_keys:
        if key not in data:
            raise ValueError(f"Missing top-level key: {key}")
    deconstruction = data["compositional_deconstruction"]
    if not isinstance(deconstruction, dict):
        raise ValueError("compositional_deconstruction must be an object.")
    if not isinstance(deconstruction.get("background"), str):
        raise ValueError("background must be a string.")
    elements = deconstruction.get("elements")
    if not isinstance(elements, list) or not elements:
        raise ValueError("elements must be a non-empty array.")
    for index, element in enumerate(elements, start=1):
        if not isinstance(element, dict):
            raise ValueError(f"Element {index} must be an object.")
        if element.get("type") not in {"obj", "text"}:
            raise ValueError(f"Element {index} type must be obj or text.")
        bbox = element.get("bbox")
        if not isinstance(bbox, list) or len(bbox) != 4:
            raise ValueError(f"Element {index} bbox must be [y1, x1, y2, x2].")
        if not all(isinstance(value, (int, float)) for value in bbox):
            raise ValueError(f"Element {index} bbox values must be numbers.")
        y1, x1, y2, x2 = bbox
        if not (0 <= y1 < y2 <= 1000 and 0 <= x1 < x2 <= 1000):
            raise ValueError(f"Element {index} bbox is out of range: {bbox}")
        if element["type"] == "text" and "text" not in element:
            raise ValueError(f"Element {index} text element is missing text.")
        if not isinstance(element.get("desc"), str):
            raise ValueError(f"Element {index} desc must be a string.")


def repair_caption(data: Any) -> Any:
    if not isinstance(data, dict):
        return data
    elements = data.get("compositional_deconstruction", {}).get("elements", [])
    if not isinstance(elements, list):
        return data
    for element in elements:
        if not isinstance(element, dict) or element.get("type") != "text" or "text" in element:
            continue
        desc = element.get("desc")
        if not isinstance(desc, str):
            continue
        match = re.search(r"(?:text\s+)?reading\s+'([^']+)'", desc)
        if match:
            element["text"] = match.group(1).replace("\\n", "\n")
            element["desc"] = re.sub(r"\s*(?:text\s+)?reading\s+'[^']+'", "", desc).strip(" .") + "."
    return data


def main() -> int:
    args = parse_args()
    image_path = args.image.expanduser().resolve()
    prompt_path = args.prompt.expanduser().resolve()
    if not image_path.exists():
        print(f"Image not found: {image_path}", file=sys.stderr)
        return 2
    if not prompt_path.exists():
        print(f"Prompt not found: {prompt_path}", file=sys.stderr)
        return 2

    width, height = image_size(image_path)
    aspect_ratio = infer_aspect_ratio(args.aspect_ratio, width, height)
    prompt = render_prompt(prompt_path, aspect_ratio)

    started = time.time()
    content = call_model(args.model, prompt, image_path, args.temperature, args.thinking_level)
    elapsed = time.time() - started

    if args.raw_out:
        args.raw_out.expanduser().resolve().write_text(content, encoding="utf-8")
    if not content.strip():
        raise SystemExit(f"Model returned no final content after {elapsed:.2f}s.")

    data = repair_caption(extract_json(content))
    validate_caption(data)
    output = json.dumps(
        data,
        ensure_ascii=False,
        separators=(",", ":") if args.minified else None,
        indent=None if args.minified else 2,
    )
    if args.out:
        args.out.expanduser().resolve().write_text(output + "\n", encoding="utf-8")
    else:
        print(output)

    print(f"Generated {len(data['compositional_deconstruction']['elements'])} elements in {elapsed:.2f}s.", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
