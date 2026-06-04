# Prompt BBox JSON Agent

First-pass harness for using a small vision model to extract layout bounding boxes and short labels from design images. The output is intentionally simpler than the final Ideogram-style prompt: image in, normalized bbox JSON out.

## Frontend App

The project includes a purely client-side web app for testing images in the browser:

- bundled example images for the mango and Flow posters
- drag/drop upload
- paste image from clipboard
- manual Gemini API key entry
- API key, model, and thinking level saved in browser localStorage
- bbox overlay drawn on a canvas above the image
- generated prompt, parsed JSON, and raw model response tabs
- up to 10 recent uploaded/pasted images saved in localStorage with their bbox data and prompts

Start a static server from this folder:

```bash
python3 -m http.server 5173
```

Open:

```text
http://localhost:5173
```

Do not open `index.html` directly with `file://`; browser security rules block `fetch()` from loading the bundled example JSON and prompt files that way.

The frontend is static HTML/CSS/JS. It sends images directly from the browser to Gemini using the API key you enter. There is no backend proxy and no server-side storage.

## Setup

```bash
python3 -m pip install -r requirements.txt
export GEMINI_API_KEY="..."
```

`GOOGLE_API_KEY` also works if that is how your Gemini credentials are configured.

## Run

```bash
python3 generate_bboxes.py mango-sago-poster-design.webp \
  --thinking-level minimal \
  --out mango-sago-bboxes.json \
  --raw-out mango-sago-raw.txt
```

Try the second poster:

```bash
python3 generate_bboxes.py cat-poster.webp \
  --thinking-level minimal \
  --out cat-poster-bboxes.json
```

If `minimal` under-detects small text or logos, retry with:

```bash
python3 generate_bboxes.py cat-poster.webp --thinking-level low
```

## Output Shape

Coordinates are normalized to the full image:

- `x=0` left, `x=1000` right
- `y=0` top, `y=1000` bottom
- portrait and landscape images still use the same `0..1000` coordinate range

Expected JSON:

```json
{
  "image_summary": "one short sentence",
  "coordinate_space": "normalized_0_1000",
  "elements": [
    {
      "id": 1,
      "type": "text",
      "label": "main title",
      "text": "MANGO SAGO SOCIAL",
      "bbox": [270, 40, 720, 360],
      "notes": "large red stacked headline"
    }
  ]
}
```

The existing `mango-sago-poster-design.txt` file can be used as the human reference prompt when judging whether the generated boxes are good enough for the next prompt-generation step.

## Visual Check

Render an overlay to inspect the generated coordinates:

```bash
python3 draw_bboxes.py mango-sago-poster-design.webp mango-sago-bboxes.json \
  --out mango-sago-overlay.jpg
```

## Ideogram Caption Generation

Generate the final official Ideogram caption JSON directly from a reference image with Google GenAI:

```bash
python3 generate_ideogram_caption_direct.py cat-poster.webp \
  --model gemma-4-26b-a4b-it \
  --thinking-level minimal \
  --out cat-poster-ideogram-caption.json \
  --raw-out cat-poster-ideogram-raw.txt \
  --minified
```

This is the primary workflow. It asks the model to inspect the image and directly emit the final
Ideogram JSON with `[y1, x1, y2, x2]` bboxes.

`generate_ideogram_caption.py` is only a legacy/debug helper for converting old bbox JSON into the
Ideogram shape. Prefer the direct script for real prompt generation because it can write richer
`high_level_description`, `background`, text, and element descriptions from the reference image.

Prompt history is kept for comparison:

- `prompts/ideogram_reference_caption.small.md` is the first smaller reference-caption prompt.
- `prompts/ideogram_reference_caption.verbose_oversegmenting.md` is the richer version that produced overly detailed bbox segmentation.
- `prompts/ideogram_reference_caption.md` is the current tuned prompt, with stronger descriptions and anti-oversegmentation rules.

See `PROGRESS.md` for a chronological implementation and testing log.

The live `index.html` preview now expects official Ideogram caption JSON only. The previous bbox-only
HTML app is backed up in `legacy-html-bbox-ui/`.

The preview includes a master Edit Mode. Select an element, drag its layer on the canvas, or resize
it from the square handles. The layer sidebar, bbox fields, element text/description, Elements tab,
and JSON tab update live using Ideogram `[y1, x1, y2, x2]` coordinates.
