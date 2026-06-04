#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


COLORS = [
    "#ef4444",
    "#2563eb",
    "#16a34a",
    "#d97706",
    "#7c3aed",
    "#0891b2",
    "#be123c",
    "#4d7c0f",
]


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Draw normalized bbox JSON over an image.")
    parser.add_argument("image", type=Path)
    parser.add_argument("json_file", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    return parser.parse_args()


def normalized_to_pixels(bbox: list[float], width: int, height: int) -> tuple[int, int, int, int]:
    x0, y0, x1, y1 = bbox
    return (
        round(x0 / 1000 * width),
        round(y0 / 1000 * height),
        round(x1 / 1000 * width),
        round(y1 / 1000 * height),
    )


def main() -> int:
    args = parse_args()
    image_path = args.image.expanduser().resolve()
    json_path = args.json_file.expanduser().resolve()
    out_path = args.out.expanduser().resolve()

    data = json.loads(json_path.read_text(encoding="utf-8"))
    elements = data.get("elements", [])

    with Image.open(image_path) as source:
        image = source.convert("RGBA")

    overlay = Image.new("RGBA", image.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    font = ImageFont.load_default()

    for index, element in enumerate(elements):
        bbox = element.get("bbox")
        if not bbox:
            continue

        color = COLORS[index % len(COLORS)]
        x0, y0, x1, y1 = normalized_to_pixels(bbox, *image.size)
        label = f"{element.get('id', index + 1)} {element.get('label', 'element')}"

        draw.rectangle((x0, y0, x1, y1), outline=color, width=max(3, image.width // 500))
        text_bbox = draw.textbbox((0, 0), label, font=font)
        label_width = text_bbox[2] - text_bbox[0] + 12
        label_height = text_bbox[3] - text_bbox[1] + 8
        label_y = max(0, y0 - label_height)

        draw.rectangle((x0, label_y, x0 + label_width, label_y + label_height), fill=color)
        draw.text((x0 + 6, label_y + 4), label, fill="white", font=font)

    composed = Image.alpha_composite(image, overlay).convert("RGB")
    composed.save(out_path)
    print(out_path)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
