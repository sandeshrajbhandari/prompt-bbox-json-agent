# Progress

This log records the main implementation and evaluation steps in chronological order.

## 1. Initial Static Web App

- Started with a static browser app for previewing reference images and bbox JSON.
- The original app expected bbox JSON in `[x0, y0, x1, y1]` order and drew overlays on a preview image.
- The original frontend called Gemini directly from the browser and included API-key/model/thinking controls.

## 2. Local Vision Model Testing

- Started a local static server on `http://localhost:5173`.
- Tested the local OpenAI-compatible server at `http://localhost:8080/v1/chat/completions`.
- Found `.webp` data URLs failed with the local server, so test images were converted to JPEG for local model runs.
- Tested `Qwen3.5-9B-Q5_K_M:instruct`:
  - basic vision worked;
  - bbox JSON validated;
  - fast, but OCR/layout quality was mixed.
- Tested `Gemma-4-26B-A4B-it-UD-IQ4_NL:instruct`:
  - better OCR on Mango event details;
  - slower;
  - poor layout on the cat poster in one run.
- Tested non-suffixed Gemma route:
  - reasoning path worked;
  - image token settings initially triggered llama.cpp `n_ubatch` assertion failures;
  - after fixing server config and increasing completion tokens, Gemma produced stronger cat-poster bboxes.

## 3. Ideogram JSON Caption Workflow

- Pulled the Ideogram JSON-caption prompt from the gist supplied by the user.
- Added a deterministic converter, `generate_ideogram_caption.py`, to transform old bbox JSON into an Ideogram-shaped caption.
- Learned from `caption_verifier.py` that official Ideogram caption JSON allows only:
  - `high_level_description`
  - optional `style_description`
  - `compositional_deconstruction`
- Removed top-level `aspect_ratio` from generated caption JSON because it is not official schema.
- Added `draw_ideogram_caption.py` to render `[y1, x1, y2, x2]` Ideogram bboxes for visual checks.

## 4. Direct Gemini Caption Generation

- Added `generate_ideogram_caption_direct.py` to generate the final Ideogram JSON directly from a reference image using Google GenAI.
- Set up Gemini API usage through `GEMINI_API_KEY`.
- Fixed Google GenAI upload for `.webp` images by explicitly passing MIME type.
- Verified direct cat-poster and mango-poster outputs with `caption_verifier.py`.
- Made the direct script the primary workflow and kept the converter as a legacy/debug helper.

## 5. Prompt Iterations

- Created a small initial prompt focused on basic reference-to-Ideogram conversion.
- Issue: the first direct Ideogram responses were technically valid but too shallow for reference-image reconstruction.
  - `high_level_description` often collapsed to one plain sentence, such as only naming the artifact.
  - `compositional_deconstruction.background` often became a generic layout summary instead of describing the canvas, color field, visual hierarchy, spacing, major decorative systems, and overall design context.
  - This made the JSON pass schema checks while still being weak as a generation prompt.
  - Fixed by adding explicit "bad vs good" examples, asking for reconstruction-grade descriptions, and emphasizing very descriptive high-level and background fields.
- Expanded it with richer Ideogram prompt discipline:
  - stronger high-level description;
  - richer background descriptions;
  - exhaustive text preservation;
  - specificity/no-hedging rules;
  - optional style description.
- Issue: the richer prompt swung too far in the other direction and over-segmented the Mango poster into too many small elements.
  - It treated the image like an object-detection task.
  - Decorative marks, tiny accents, adjacent text fragments, and parts of product clusters were split into separate bboxes.
  - This made the canvas harder to edit and produced noisier reference prompts.
- Added explicit anti-oversegmentation rules:
  - target roughly 6-12 useful design/layout regions;
  - group product clusters;
  - group logical text blocks;
  - treat the task as reconstruction, not object detection.
- Kept the current tuned prompt between those extremes:
  - richer than the first small prompt;
  - less granular than the over-segmenting verbose prompt;
  - focused on useful design regions that a generator or editor can act on.
- Stored prompt variants:
  - `prompts/ideogram_reference_caption.small.md`
  - `prompts/ideogram_reference_caption.verbose_oversegmenting.md`
  - current tuned prompt in `prompts/ideogram_reference_caption.md`

## 6. Preview UI Migration

- Backed up the old bbox-only UI in `legacy-html-bbox-ui/`.
- Rebuilt the live HTML app to support official Ideogram caption JSON only.
- Added Preview mode for:
  - image preview;
  - bbox overlay;
  - caption/background/elements/json tabs;
  - copy prompt JSON.
- Updated examples to load Ideogram JSON files directly.

## 7. Edit Mode

- Added a master `Edit Mode` separate from the Preview output tabs.
- Implemented a dedicated HTML canvas editor.
- Drew the original image as a dimmed reference background with configurable opacity.
- Made each bbox an editable layer.
- Fixed an early layer bug where moving a layer sampled a new source region instead of carrying the original crop:
  - each layer now has a fixed source crop;
  - the JSON bbox is the editable destination.
- Added:
  - layer sidebar;
  - smaller layers sorted above larger layers for easier overlapping selection;
  - layer highlight sync between canvas and sidebar;
  - hide/show layer controls;
  - move and resize handles;
  - aspect-ratio lock toggle;
  - canvas aspect ratio presets;
  - editable text and description fields;
  - copy JSON in Edit Mode.

## 8. Edit Mode Issues And Fixes

- Issue: dragging layers caused page height to grow and browser scrollbar to shrink.
  - Fixed by pinning the app shell to `100vh`, containing overflow, and making the layer sidebar scroll internally.
- Issue: text layers showed intrusive white bars.
  - Removed the first white strip implementation.
  - Later restored text previews with a contained white backing and fitted text inside the bbox.
- Issue: sidebar selection did not update when selecting a bbox on canvas.
  - Fixed sidebar re-render and active state after canvas hit-testing.
- Issue: hidden layers could still interfere with selection/drawing.
  - Hidden layers are now skipped for canvas draw and hit-testing.

## 9. Current State

- Primary generation path: `generate_ideogram_caption_direct.py`.
- Current prompt: `prompts/ideogram_reference_caption.md`.
- Official verifier: `caption_verifier.py`.
- Live app: `index.html`, `app.js`, `styles.css`.
- Current Mango direct JSON uses useful coarse grouping with 8 elements.
- Existing checked JSON files pass `caption_verifier.py`.
