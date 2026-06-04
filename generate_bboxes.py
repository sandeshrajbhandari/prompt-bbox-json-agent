#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path
from typing import Any

from PIL import Image


DEFAULT_MODEL = "gemma-4-26b-a4b-it"
DEFAULT_PROMPT = Path(__file__).parent / "prompts" / "bbox_extraction.md"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Generate normalized bbox JSON with short labels for a design image."
    )
    parser.add_argument("image", type=Path, help="Path to the image to analyze.")
    parser.add_argument(
        "--model",
        default=DEFAULT_MODEL,
        help=f"Gemini/Gemma model id to call. Default: {DEFAULT_MODEL}",
    )
    parser.add_argument(
        "--thinking-level",
        default="minimal",
        help="Thinking level passed to google-genai: minimal, low, medium, or high.",
    )
    parser.add_argument(
        "--prompt",
        type=Path,
        default=DEFAULT_PROMPT,
        help="Prompt template path.",
    )
    parser.add_argument(
        "--out",
        type=Path,
        help="Optional path to write parsed JSON. Prints to stdout by default.",
    )
    parser.add_argument(
        "--raw-out",
        type=Path,
        help="Optional path to save the raw model text before JSON parsing.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Validate local inputs and print the final prompt without calling the API.",
    )
    return parser.parse_args()


def load_prompt(prompt_path: Path, image_path: Path) -> str:
    prompt = prompt_path.read_text(encoding="utf-8")
    width, height = image_size(image_path)
    return (
        f"{prompt}\n\n"
        f"Image metadata from local file: width={width}px, height={height}px.\n"
        "Remember: output bboxes in normalized 0..1000 image coordinates, not pixels."
    )


def image_size(image_path: Path) -> tuple[int, int]:
    with Image.open(image_path) as img:
        return img.size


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


def validate_bbox_json(data: Any) -> None:
    if not isinstance(data, dict):
        raise ValueError("Top-level JSON must be an object.")
    if data.get("coordinate_space") != "normalized_0_1000":
        raise ValueError('coordinate_space must be "normalized_0_1000".')
    elements = data.get("elements")
    if not isinstance(elements, list) or not elements:
        raise ValueError("elements must be a non-empty array.")

    allowed_types = {"text", "object", "logo", "badge", "decoration", "background_shape"}
    for index, element in enumerate(elements, start=1):
        if not isinstance(element, dict):
            raise ValueError(f"Element {index} must be an object.")
        element_type = element.get("type")
        if element_type not in allowed_types:
            raise ValueError(
                f"Element {index} type must be one of {sorted(allowed_types)}."
            )
        bbox = element.get("bbox")
        if not isinstance(bbox, list) or len(bbox) != 4:
            raise ValueError(f"Element {index} bbox must be a 4-number list.")
        if not all(isinstance(value, (int, float)) for value in bbox):
            raise ValueError(f"Element {index} bbox values must be numbers.")

        x0, y0, x1, y1 = bbox
        if not (0 <= x0 < x1 <= 1000 and 0 <= y0 < y1 <= 1000):
            raise ValueError(
                f"Element {index} bbox must be ordered and within 0..1000: {bbox}"
            )
        if not str(element.get("label", "")).strip():
            raise ValueError(f"Element {index} needs a short label.")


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
        raise ValueError(
            f"Unsupported thinking level {value!r}. Use minimal, low, medium, or high."
        )
    return normalized


def generate(prompt: str, image_path: Path, model: str, thinking_level: str) -> str:
    try:
        from google import genai
        from google.genai import types
    except ModuleNotFoundError as exc:
        raise RuntimeError(
            "Missing dependency google-genai. Run: python3 -m pip install -r requirements.txt"
        ) from exc

    if not (os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")):
        raise RuntimeError("Set GEMINI_API_KEY or GOOGLE_API_KEY before calling the model.")

    client = genai.Client()
    image_file = client.files.upload(file=str(image_path))

    response = client.models.generate_content(
        model=model,
        contents=[image_file, prompt],
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            thinking_config=types.ThinkingConfig(
                thinking_level=normalize_thinking_level(thinking_level)
            ),
        ),
    )
    return response.text or ""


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

    prompt = load_prompt(prompt_path, image_path)

    if args.dry_run:
        print(prompt)
        return 0

    raw_text = generate(prompt, image_path, args.model, args.thinking_level)
    if args.raw_out:
        args.raw_out.expanduser().resolve().write_text(raw_text, encoding="utf-8")

    data = extract_json(raw_text)
    validate_bbox_json(data)

    output = json.dumps(data, indent=2, ensure_ascii=False)
    if args.out:
        args.out.expanduser().resolve().write_text(output + "\n", encoding="utf-8")
    else:
        print(output)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
