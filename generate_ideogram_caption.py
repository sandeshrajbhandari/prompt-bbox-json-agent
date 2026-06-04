#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path
from typing import Any


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Convert prompt-bbox JSON into an Ideogram 4 structured caption JSON."
    )
    parser.add_argument("bbox_json", type=Path, help="BBox JSON from generate_bboxes.py or the web app.")
    parser.add_argument(
        "--aspect-ratio",
        default="auto",
        help="Target W:H aspect ratio. Use auto with --image-width/--image-height or inferred examples.",
    )
    parser.add_argument("--image-width", type=int, help="Reference image width in pixels.")
    parser.add_argument("--image-height", type=int, help="Reference image height in pixels.")
    parser.add_argument("--out", type=Path, help="Optional file path to write the caption JSON.")
    parser.add_argument("--minified", action="store_true", help="Write single-line minified JSON.")
    return parser.parse_args()


def load_json(path: Path) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise SystemExit(f"Invalid JSON in {path}: {exc}") from exc


def infer_aspect_ratio(value: str, width: int | None, height: int | None) -> str:
    if value != "auto":
        return value
    if width and height:
        divisor = math.gcd(width, height)
        return f"{width // divisor}:{height // divisor}"
    return "2:3"


def ideogram_bbox(bbox: Any) -> list[int | float]:
    if not isinstance(bbox, list) or len(bbox) != 4:
        raise ValueError(f"Expected [x0, y0, x1, y1] bbox, got {bbox!r}")
    x0, y0, x1, y1 = bbox
    return [y0, x0, y1, x1]


def normalize_type(element_type: str) -> str:
    return "text" if element_type == "text" else "obj"


def text_desc(element: dict[str, Any]) -> str:
    label = str(element.get("label") or "text block")
    notes = str(element.get("notes") or "").strip()
    if notes:
        return f"{label}. {notes}"
    return f"{label}. Visible text block positioned to match the reference layout."


def object_desc(element: dict[str, Any]) -> str:
    label = str(element.get("label") or element.get("type") or "design element")
    element_type = str(element.get("type") or "object")
    notes = str(element.get("notes") or "").strip()
    if notes:
        return f"{label}, {element_type}. {notes}"
    return f"{label}, {element_type}. Positioned to match the reference layout."


def build_caption(data: dict[str, Any], aspect_ratio: str) -> dict[str, Any]:
    if data.get("coordinate_space") != "normalized_0_1000":
        raise SystemExit('Expected coordinate_space "normalized_0_1000".')
    elements = data.get("elements")
    if not isinstance(elements, list) or not elements:
        raise SystemExit("Expected a non-empty elements array.")

    background_parts: list[str] = []
    output_elements: list[dict[str, Any]] = []

    for element in elements:
        if not isinstance(element, dict):
            continue
        element_type = str(element.get("type") or "")
        converted = {
            "type": normalize_type(element_type),
            "bbox": ideogram_bbox(element.get("bbox")),
        }
        if element_type == "text":
            converted["text"] = element.get("text")
            converted["desc"] = text_desc(element)
        else:
            converted["desc"] = object_desc(element)

        if element_type == "background_shape":
            background_parts.append(converted["desc"])
        else:
            output_elements.append(converted)

    summary = str(data.get("image_summary") or "Reference image layout recreation.").strip()
    background = "Graphic design reference with the same overall canvas, color palette, spacing, and visual hierarchy."
    if background_parts:
        background += " " + " ".join(background_parts)

    return {
        "high_level_description": summary,
        "compositional_deconstruction": {
            "background": background,
            "elements": output_elements,
        },
    }


def main() -> int:
    args = parse_args()
    data = load_json(args.bbox_json.expanduser().resolve())
    aspect_ratio = infer_aspect_ratio(args.aspect_ratio, args.image_width, args.image_height)
    caption = build_caption(data, aspect_ratio)

    if args.minified:
        output = json.dumps(caption, ensure_ascii=False, separators=(",", ":"))
    else:
        output = json.dumps(caption, indent=2, ensure_ascii=False)

    if args.out:
        args.out.expanduser().resolve().write_text(output + "\n", encoding="utf-8")
    else:
        print(output)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
