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
    parser = argparse.ArgumentParser(description="Draw Ideogram caption [y1,x1,y2,x2] bboxes.")
    parser.add_argument("image", type=Path, help="Reference image path.")
    parser.add_argument("caption_json", type=Path, help="Ideogram caption JSON path.")
    parser.add_argument("--out", type=Path, required=True, help="Overlay image output path.")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    data = json.loads(args.caption_json.read_text(encoding="utf-8"))
    elements = data["compositional_deconstruction"]["elements"]

    image = Image.open(args.image).convert("RGB")
    draw = ImageDraw.Draw(image)
    width, height = image.size
    line_width = max(2, round(width / 380))
    font = ImageFont.load_default()

    for index, element in enumerate(elements, start=1):
        color = COLORS[(index - 1) % len(COLORS)]
        y1, x1, y2, x2 = element["bbox"]
        left = round((x1 / 1000) * width)
        top = round((y1 / 1000) * height)
        right = round((x2 / 1000) * width)
        bottom = round((y2 / 1000) * height)
        label = f"{index} {element.get('type', 'element')}"

        draw.rectangle([left, top, right, bottom], outline=color, width=line_width)
        label_box = draw.textbbox((left, top), label, font=font)
        label_width = label_box[2] - label_box[0] + 8
        label_height = label_box[3] - label_box[1] + 6
        label_top = max(0, top - label_height)
        draw.rectangle([left, label_top, left + label_width, label_top + label_height], fill=color)
        draw.text((left + 4, label_top + 3), label, fill="white", font=font)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    image.save(args.out, quality=92)
    print(args.out.resolve())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
