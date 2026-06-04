const COLORS = ["#ef4444", "#2563eb", "#16a34a", "#d97706", "#7c3aed", "#0891b2", "#be123c", "#4d7c0f"];

const EXAMPLES = [
  {
    id: "mango",
    name: "Mango Sago Social",
    imageUrl: "mango-sago-poster-design.webp",
    jsonUrl: "mango-sago-ideogram-direct.json",
  },
  {
    id: "flow",
    name: "Flow Poster",
    imageUrl: "cat-poster.webp",
    jsonUrl: "cat-poster-ideogram-caption.json",
  },
];

const els = {
  examples: document.querySelector("#examples"),
  imageInput: document.querySelector("#imageInput"),
  jsonInput: document.querySelector("#jsonInput"),
  pasteJson: document.querySelector("#pasteJson"),
  copyJsonPreview: document.querySelector("#copyJsonPreview"),
  copyJsonEdit: document.querySelector("#copyJsonEdit"),
  status: document.querySelector("#status"),
  aspectRatio: document.querySelector("#aspectRatio"),
  elementCount: document.querySelector("#elementCount"),
  previewImage: document.querySelector("#previewImage"),
  canvas: document.querySelector("#bboxCanvas"),
  modeTabs: document.querySelectorAll(".mode-tab"),
  modePanels: document.querySelectorAll(".mode-panel"),
  editCanvas: document.querySelector("#editCanvas"),
  layerList: document.querySelector("#layerList"),
  lockAspect: document.querySelector("#lockAspect"),
  canvasAspect: document.querySelector("#canvasAspect"),
  imageOpacity: document.querySelector("#imageOpacity"),
  bboxY1: document.querySelector("#bboxY1"),
  bboxX1: document.querySelector("#bboxX1"),
  bboxY2: document.querySelector("#bboxY2"),
  bboxX2: document.querySelector("#bboxX2"),
  elementText: document.querySelector("#elementText"),
  elementDesc: document.querySelector("#elementDesc"),
  editSummary: document.querySelector("#editSummary"),
  captionOutput: document.querySelector("#captionOutput"),
  backgroundOutput: document.querySelector("#backgroundOutput"),
  elementsOutput: document.querySelector("#elementsOutput"),
  jsonOutput: document.querySelector("#jsonOutput"),
  tabs: document.querySelectorAll(".tab"),
  tabPanels: document.querySelectorAll(".tab-panel"),
};

let current = {
  imageUrl: "",
  caption: null,
};
let selectedElementIndex = 0;
let activeMode = "preview";
let dragState = null;
let editImage = new Image();
let layerSourceBboxes = [];
let hiddenLayerIndexes = new Set();

init();

function init() {
  bindEvents();
  renderExamples();
  loadExample(EXAMPLES[0]);
}

function bindEvents() {
  els.imageInput.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    current.imageUrl = await fileToDataUrl(file);
    els.previewImage.src = current.imageUrl;
    editImage.src = current.imageUrl;
    setStatus(`Loaded image: ${file.name}`);
  });

  els.jsonInput.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    loadCaptionFromText(text, file.name);
  });

  els.pasteJson.addEventListener("click", async () => {
    try {
      const text = prompt("Paste Ideogram caption JSON");
      if (text) loadCaptionFromText(text, "pasted JSON");
    } catch (error) {
      setStatus(error?.message || String(error));
    }
  });

  els.previewImage.addEventListener("load", drawBoxes);
  editImage.addEventListener("load", () => {
    drawEditCanvas();
  });
  window.addEventListener("resize", () => {
    drawBoxes();
    drawEditCanvas();
  });
  els.editCanvas.addEventListener("pointerdown", onEditPointerDown);
  els.editCanvas.addEventListener("pointermove", onEditPointerMove);
  els.editCanvas.addEventListener("pointerup", endEditDrag);
  els.editCanvas.addEventListener("pointercancel", endEditDrag);

  [els.bboxY1, els.bboxX1, els.bboxY2, els.bboxX2].forEach((input) => {
    input.addEventListener("input", applyBboxInputs);
  });
  els.elementText.addEventListener("input", applyElementText);
  els.elementDesc.addEventListener("input", applyElementDesc);
  els.lockAspect.addEventListener("change", drawEditCanvas);
  els.canvasAspect.addEventListener("change", drawEditCanvas);
  els.imageOpacity.addEventListener("input", drawEditCanvas);
  els.copyJsonPreview.addEventListener("click", () => copyPromptJson());
  els.copyJsonEdit.addEventListener("click", () => copyPromptJson());

  els.tabs.forEach((tab) => {
    tab.addEventListener("click", () => activateTab(tab.dataset.tab));
  });
  els.modeTabs.forEach((tab) => {
    tab.addEventListener("click", () => activateMode(tab.dataset.mode));
  });
}

function renderExamples() {
  els.examples.innerHTML = "";
  EXAMPLES.forEach((example) => {
    const button = document.createElement("button");
    button.className = "thumb-button";
    button.type = "button";
    button.innerHTML = `
      <img alt="" src="${example.imageUrl}">
      <span><strong>${escapeHtml(example.name)}</strong><span>Ideogram JSON</span></span>
    `;
    button.addEventListener("click", () => loadExample(example));
    els.examples.append(button);
  });
}

async function loadExample(example) {
  setStatus(`Loading ${example.name}...`);
  const caption = await fetchJson(example.jsonUrl);
  validateCaption(caption);
  current = {
    imageUrl: example.imageUrl,
    caption,
  };
  resetEditorState(caption);
  els.previewImage.src = example.imageUrl;
  editImage.src = example.imageUrl;
  renderCaption();
  syncEditPanel();
  setStatus("Example loaded.");
}

function loadCaptionFromText(text, name) {
  const caption = JSON.parse(text);
  validateCaption(caption);
  current.caption = caption;
  resetEditorState(caption);
  renderCaption();
  setStatus(`Loaded caption: ${name}`);
}

function resetEditorState(caption) {
  const elements = caption?.compositional_deconstruction?.elements || [];
  selectedElementIndex = 0;
  layerSourceBboxes = elements.map((element) => [...element.bbox]);
  hiddenLayerIndexes = new Set();
}

function renderCaption() {
  const caption = current.caption;
  if (!caption) return;

  const deconstruction = caption.compositional_deconstruction;
  const elements = deconstruction.elements || [];

  els.aspectRatio.textContent = "official";
  els.elementCount.textContent = String(elements.length);
  els.captionOutput.textContent = caption.high_level_description || "";
  els.backgroundOutput.textContent = deconstruction.background || "";
  els.elementsOutput.textContent = elements
    .map((element, index) => {
      const text = element.type === "text" ? `\ntext: ${element.text ?? ""}` : "";
      return `${index + 1}. ${element.type} [${element.bbox.join(", ")}]${text}\n${element.desc || ""}`;
    })
    .join("\n\n");
  els.jsonOutput.textContent = JSON.stringify(caption, null, 2);
  renderLayerList(elements);
  syncEditPanel();

  drawBoxes();
}

function renderLayerList(elements) {
  els.layerList.innerHTML = "";
  const ordered = layerOrder(elements);
  ordered.forEach((index) => {
    const element = elements[index];
    const button = document.createElement("button");
    button.className = `layer-button${index === selectedElementIndex ? " active" : ""}${hiddenLayerIndexes.has(index) ? " hidden" : ""}`;
    button.type = "button";
    button.innerHTML = `
      <span class="layer-chip">${index + 1}</span>
      <span><strong>${escapeHtml(elementLabel(element, index))}</strong><span>${escapeHtml(bboxSizeLabel(element.bbox))}</span></span>
      <span class="layer-visibility" role="button" tabindex="0" title="${hiddenLayerIndexes.has(index) ? "Show layer" : "Hide layer"}">${hiddenLayerIndexes.has(index) ? "Show" : "Hide"}</span>
    `;
    button.addEventListener("click", () => {
      selectedElementIndex = index;
      syncEditPanel();
      renderLayerList(elements);
      drawBoxes();
      drawEditCanvas();
    });
    const visibility = button.querySelector(".layer-visibility");
    visibility.addEventListener("click", (event) => {
      event.stopPropagation();
      toggleLayerVisibility(index);
    });
    visibility.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        event.stopPropagation();
        toggleLayerVisibility(index);
      }
    });
    els.layerList.append(button);
  });
  selectedElementIndex = clamp(selectedElementIndex, 0, Math.max(0, elements.length - 1));
}

function toggleLayerVisibility(index) {
  if (hiddenLayerIndexes.has(index)) {
    hiddenLayerIndexes.delete(index);
  } else {
    hiddenLayerIndexes.add(index);
  }
  const elements = current.caption?.compositional_deconstruction?.elements || [];
  renderLayerList(elements);
  drawBoxes();
  drawEditCanvas();
}

function ensureLayerState(elements) {
  if (layerSourceBboxes.length !== elements.length) {
    layerSourceBboxes = elements.map((element, index) => layerSourceBboxes[index] || [...element.bbox]);
    hiddenLayerIndexes = new Set([...hiddenLayerIndexes].filter((index) => index < elements.length));
  }
}

function syncEditPanel() {
  const element = selectedElement();
  if (!element) {
    [els.bboxY1, els.bboxX1, els.bboxY2, els.bboxX2, els.elementText, els.elementDesc].forEach((input) => {
      input.value = "";
      input.disabled = true;
    });
    els.editSummary.textContent = "";
    drawEditCanvas();
    return;
  }

  [els.bboxY1, els.bboxX1, els.bboxY2, els.bboxX2, els.elementText, els.elementDesc].forEach((input) => {
    input.disabled = false;
  });
  const [y1, x1, y2, x2] = element.bbox;
  els.bboxY1.value = String(Math.round(y1));
  els.bboxX1.value = String(Math.round(x1));
  els.bboxY2.value = String(Math.round(y2));
  els.bboxX2.value = String(Math.round(x2));
  els.elementText.value = element.type === "text" ? element.text ?? "" : "";
  els.elementText.disabled = element.type !== "text";
  els.elementDesc.value = element.desc || "";
  els.editSummary.textContent = editSummaryText(element);
  drawEditCanvas();
}

function selectedElement() {
  return current.caption?.compositional_deconstruction?.elements?.[selectedElementIndex] || null;
}

function elementLabel(element, index) {
  const text = element.type === "text" && element.text ? `: ${element.text.replace(/\s+/g, " ").slice(0, 36)}` : "";
  return `${element.type}${text}`;
}

function bboxSizeLabel(bbox) {
  const [y1, x1, y2, x2] = bbox;
  return `${Math.round(x2 - x1)}w x ${Math.round(y2 - y1)}h`;
}

function layerOrder(elements) {
  return elements
    .map((element, index) => ({ index, area: bboxArea(element.bbox) }))
    .sort((a, b) => a.area - b.area || a.index - b.index)
    .map((item) => item.index);
}

function bboxArea(bbox) {
  const [y1, x1, y2, x2] = bbox;
  return Math.max(0, y2 - y1) * Math.max(0, x2 - x1);
}

function editSummaryText(element) {
  const [y1, x1, y2, x2] = element.bbox.map((value) => Math.round(value));
  const height = y2 - y1;
  const width = x2 - x1;
  const text = element.type === "text" ? `\ntext: ${element.text ?? ""}` : "";
  return `bbox: [${y1}, ${x1}, ${y2}, ${x2}]\nsize: ${width}w x ${height}h${text}\ndesc: ${element.desc || ""}`;
}

function applyBboxInputs() {
  const element = selectedElement();
  if (!element) return;
  const bbox = [
    Number(els.bboxY1.value),
    Number(els.bboxX1.value),
    Number(els.bboxY2.value),
    Number(els.bboxX2.value),
  ];
  if (!bbox.every(Number.isFinite)) return;
  element.bbox = normalizeBbox(bbox);
  updateEditedCaption();
}

function applyElementText() {
  const element = selectedElement();
  if (!element || element.type !== "text") return;
  element.text = els.elementText.value;
  updateEditedCaption();
}

function applyElementDesc() {
  const element = selectedElement();
  if (!element) return;
  element.desc = els.elementDesc.value;
  updateEditedCaption();
}

function updateEditedCaption() {
  const elements = current.caption?.compositional_deconstruction?.elements || [];
  selectedElementIndex = clamp(selectedElementIndex, 0, Math.max(0, elements.length - 1));
  ensureLayerState(elements);
  renderLayerList(elements);
  syncEditPanel();
  renderCaptionOutputsOnly();
  drawBoxes();
  drawEditCanvas();
}

function renderCaptionOutputsOnly() {
  const caption = current.caption;
  const elements = caption?.compositional_deconstruction?.elements || [];
  if (!caption) return;
  els.elementCount.textContent = String(elements.length);
  els.captionOutput.textContent = caption.high_level_description || "";
  els.backgroundOutput.textContent = caption.compositional_deconstruction.background || "";
  els.elementsOutput.textContent = elements
    .map((element, index) => {
      const text = element.type === "text" ? `\ntext: ${element.text ?? ""}` : "";
      return `${index + 1}. ${element.type} [${element.bbox.join(", ")}]${text}\n${element.desc || ""}`;
    })
    .join("\n\n");
  els.jsonOutput.textContent = JSON.stringify(caption, null, 2);
}

function validateCaption(data) {
  if (!data || typeof data !== "object") throw new Error("Caption must be a JSON object.");
  const allowedKeys = new Set(["high_level_description", "style_description", "compositional_deconstruction"]);
  const unknownKeys = Object.keys(data).filter((key) => !allowedKeys.has(key));
  if (unknownKeys.length) throw new Error(`Unknown top-level keys: ${unknownKeys.join(", ")}`);
  if (typeof data.high_level_description !== "string") throw new Error("Missing high_level_description.");

  const deconstruction = data.compositional_deconstruction;
  if (!deconstruction || typeof deconstruction !== "object") {
    throw new Error("Missing compositional_deconstruction.");
  }
  if (typeof deconstruction.background !== "string") throw new Error("Missing background.");
  if (!Array.isArray(deconstruction.elements)) throw new Error("Missing elements array.");

  deconstruction.elements.forEach((element, index) => {
    if (!["obj", "text"].includes(element.type)) {
      throw new Error(`Invalid element type at ${index + 1}.`);
    }
    if (!Array.isArray(element.bbox) || element.bbox.length !== 4) {
      throw new Error(`Invalid bbox at element ${index + 1}.`);
    }
    const [y1, x1, y2, x2] = element.bbox;
    if (![y1, x1, y2, x2].every((value) => Number.isFinite(value))) {
      throw new Error(`Non-numeric bbox at element ${index + 1}.`);
    }
    if (!(x1 >= 0 && y1 >= 0 && x2 <= 1000 && y2 <= 1000 && x1 < x2 && y1 < y2)) {
      throw new Error(`Out-of-range bbox at element ${index + 1}: ${element.bbox.join(", ")}`);
    }
    if (element.type === "text" && !("text" in element)) {
      throw new Error(`Text element ${index + 1} is missing text.`);
    }
  });
}

function drawBoxes() {
  const canvas = els.canvas;
  const image = els.previewImage;
  const elements = current.caption?.compositional_deconstruction?.elements || [];

  if (!image.complete || !image.naturalWidth) return;

  const displayWidth = image.clientWidth;
  const displayHeight = image.clientHeight;
  canvas.width = Math.round(displayWidth * devicePixelRatio);
  canvas.height = Math.round(displayHeight * devicePixelRatio);
  canvas.style.width = `${displayWidth}px`;
  canvas.style.height = `${displayHeight}px`;

  const ctx = canvas.getContext("2d");
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  ctx.clearRect(0, 0, displayWidth, displayHeight);

  if (!elements.length) return;
  els.canvas.style.pointerEvents = "none";

  ctx.lineWidth = Math.max(2, displayWidth / 420);
  ctx.font = "12px ui-sans-serif, system-ui, sans-serif";
  ctx.textBaseline = "top";

  elements.forEach((element, index) => {
    if (hiddenLayerIndexes.has(index)) return;
    const color = COLORS[index % COLORS.length];
    const { left, top, width, height } = bboxToPixels(element.bbox, displayWidth, displayHeight);
    const label = `${index + 1} ${element.type}`;

    ctx.strokeStyle = color;
    ctx.strokeRect(left, top, width, height);

    const labelWidth = Math.min(ctx.measureText(label).width + 10, displayWidth - left - 4);
    const labelHeight = 20;
    const labelTop = Math.max(0, top - labelHeight);
    ctx.fillStyle = color;
    ctx.fillRect(left, labelTop, labelWidth, labelHeight);
    ctx.fillStyle = "white";
    ctx.fillText(label, left + 5, labelTop + 3, Math.max(20, labelWidth - 10));
    ctx.globalAlpha = 1;

  });
}

function drawHandles(ctx, left, top, width, height, color) {
  const size = 10;
  const points = handlePoints(left, top, width, height);
  ctx.fillStyle = "white";
  ctx.strokeStyle = color;
  points.forEach((point) => {
    ctx.fillRect(point.x - size / 2, point.y - size / 2, size, size);
    ctx.strokeRect(point.x - size / 2, point.y - size / 2, size, size);
  });
}

function handlePoints(left, top, width, height) {
  const right = left + width;
  const bottom = top + height;
  const midX = left + width / 2;
  const midY = top + height / 2;
  return [
    { name: "nw", x: left, y: top },
    { name: "n", x: midX, y: top },
    { name: "ne", x: right, y: top },
    { name: "e", x: right, y: midY },
    { name: "se", x: right, y: bottom },
    { name: "s", x: midX, y: bottom },
    { name: "sw", x: left, y: bottom },
    { name: "w", x: left, y: midY },
  ];
}

function drawEditCanvas() {
  const canvas = els.editCanvas;
  const ctx = canvas.getContext("2d");
  const elements = current.caption?.compositional_deconstruction?.elements || [];
  ensureLayerState(elements);
  const bounds = editCanvasBounds();
  canvas.width = Math.round(bounds.width * devicePixelRatio);
  canvas.height = Math.round(bounds.height * devicePixelRatio);
  canvas.style.width = `${bounds.width}px`;
  canvas.style.height = `${bounds.height}px`;
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  ctx.clearRect(0, 0, bounds.width, bounds.height);
  ctx.fillStyle = "#d8d6cd";
  ctx.fillRect(0, 0, bounds.width, bounds.height);

  if (!editImage.complete || !editImage.naturalWidth) return;

  const frame = editFrame(bounds);
  ctx.fillStyle = "#bdb8ae";
  ctx.fillRect(frame.left - 1, frame.top - 1, frame.width + 2, frame.height + 2);
  ctx.save();
  ctx.beginPath();
  ctx.rect(frame.left, frame.top, frame.width, frame.height);
  ctx.clip();
  ctx.fillStyle = "#f7f3ea";
  ctx.fillRect(frame.left, frame.top, frame.width, frame.height);
  ctx.globalAlpha = Number(els.imageOpacity.value) || 0;
  ctx.drawImage(editImage, frame.left, frame.top, frame.width, frame.height);
  ctx.globalAlpha = 1;

  const drawOrder = elements
    .map((element, index) => ({ index, area: bboxArea(element.bbox) }))
    .sort((a, b) => b.area - a.area || a.index - b.index)
    .map((item) => item.index);

  drawOrder.forEach((index) => {
    if (hiddenLayerIndexes.has(index)) return;
    const element = elements[index];
    drawLayer(ctx, frame, element, index);
  });
  ctx.restore();
}

function drawLayer(ctx, frame, element, index) {
  const rect = bboxToFramePixels(element.bbox, frame);
  const [y1, x1, y2, x2] = layerSourceBboxes[index] || element.bbox;
  const sx = (x1 / 1000) * editImage.naturalWidth;
  const sy = (y1 / 1000) * editImage.naturalHeight;
  const sw = ((x2 - x1) / 1000) * editImage.naturalWidth;
  const sh = ((y2 - y1) / 1000) * editImage.naturalHeight;
  const color = COLORS[index % COLORS.length];

  ctx.drawImage(editImage, sx, sy, sw, sh, rect.left, rect.top, rect.width, rect.height);
  if (element.type === "text" && element.text) {
    drawTextPreview(ctx, rect, element.text);
  }

  ctx.strokeStyle = color;
  ctx.lineWidth = index === selectedElementIndex ? 3 : 1.5;
  ctx.strokeRect(rect.left, rect.top, rect.width, rect.height);
  if (index === selectedElementIndex) {
    drawHandles(ctx, rect.left, rect.top, rect.width, rect.height, color);
  }
}

function drawTextPreview(ctx, rect, text) {
  const padding = Math.max(4, Math.min(12, rect.width * 0.04, rect.height * 0.12));
  const boxLeft = rect.left + padding;
  const boxTop = rect.top + padding;
  const boxWidth = Math.max(1, rect.width - padding * 2);
  const boxHeight = Math.max(1, rect.height - padding * 2);
  const lines = fitTextLines(ctx, text, boxWidth, boxHeight);
  if (!lines.length) return;

  const lineHeight = lines[0].size * 1.15;
  const totalHeight = lineHeight * lines.length;
  const textTop = boxTop + Math.max(0, (boxHeight - totalHeight) / 2);

  ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
  ctx.fillRect(rect.left, rect.top, rect.width, rect.height);
  ctx.fillStyle = "#111";
  ctx.textBaseline = "top";
  ctx.font = `${lines[0].weight} ${lines[0].size}px ui-sans-serif, system-ui, sans-serif`;
  lines.forEach((line, lineIndex) => {
    ctx.fillText(line.text, boxLeft, textTop + lineIndex * lineHeight, boxWidth);
  });
}

function fitTextLines(ctx, text, maxWidth, maxHeight) {
  const clean = String(text).replace(/\r/g, "").trim();
  if (!clean) return [];
  const words = clean.split(/\s+/);
  const maxSize = Math.max(10, Math.min(34, Math.floor(maxHeight * 0.42)));
  const minSize = 7;

  for (let size = maxSize; size >= minSize; size -= 1) {
    ctx.font = `700 ${size}px ui-sans-serif, system-ui, sans-serif`;
    const lineHeight = size * 1.15;
    const lines = [];
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
        continue;
      }
      if (current) lines.push(current);
      current = word;
      while (ctx.measureText(current).width > maxWidth && current.length > 1) {
        let cut = current.length - 1;
        while (cut > 1 && ctx.measureText(current.slice(0, cut)).width > maxWidth) cut -= 1;
        lines.push(current.slice(0, cut));
        current = current.slice(cut);
      }
    }
    if (current) lines.push(current);
    if (lines.length * lineHeight <= maxHeight) {
      return lines.map((line) => ({ text: line, size, weight: 700 }));
    }
  }

  const size = minSize;
  ctx.font = `700 ${size}px ui-sans-serif, system-ui, sans-serif`;
  const lineHeight = size * 1.15;
  const maxLines = Math.max(1, Math.floor(maxHeight / lineHeight));
  return String(text)
    .replace(/\s+/g, " ")
    .slice(0, 120)
    .split(" ")
    .slice(0, maxLines)
    .map((line) => ({ text: line, size, weight: 700 }));
}

function editCanvasBounds() {
  const wrap = els.editCanvas.parentElement.getBoundingClientRect();
  return {
    width: Math.max(280, Math.floor(wrap.width)),
    height: Math.max(320, Math.floor(wrap.height || window.innerHeight - 120)),
  };
}

function editFrame(bounds) {
  const ratio = selectedCanvasRatio();
  let width = bounds.width - 32;
  let height = width / ratio;
  if (height > bounds.height - 32) {
    height = bounds.height - 32;
    width = height * ratio;
  }
  return {
    left: (bounds.width - width) / 2,
    top: (bounds.height - height) / 2,
    width,
    height,
  };
}

function selectedCanvasRatio() {
  const value = els.canvasAspect.value;
  if (value !== "auto") {
    const [w, h] = value.split(":").map(Number);
    return w / h;
  }
  if (editImage.naturalWidth && editImage.naturalHeight) return editImage.naturalWidth / editImage.naturalHeight;
  return 2 / 3;
}

function onEditPointerDown(event) {
  if (activeMode !== "edit") return;
  event.preventDefault();
  const elements = current.caption?.compositional_deconstruction?.elements || [];
  if (!elements.length) return;
  const point = canvasPoint(event, els.editCanvas);
  const frame = editFrame(editCanvasBounds());
  const rects = elements.map((element) => bboxToFramePixels(element.bbox, frame));
  const selectedRect = rects[selectedElementIndex];
  const handle = selectedRect ? hitHandle(point, selectedRect) : null;

  if (!handle) {
    const hitIndex = hitElement(point, rects, elements);
    if (hitIndex !== -1) {
      selectedElementIndex = hitIndex;
      syncEditPanel();
      renderLayerList(elements);
      drawBoxes();
      drawEditCanvas();
    }
  }

  const element = selectedElement();
  if (!element) return;
  const activeRect = bboxToFramePixels(element.bbox, frame);
  const mode = handle || (pointInRect(point, activeRect) ? "move" : null);
  if (!mode) return;
  dragState = {
    mode,
    startPoint: point,
    startBbox: [...element.bbox],
    startRatio: (element.bbox[3] - element.bbox[1]) / (element.bbox[2] - element.bbox[0]),
    frame,
  };
  els.editCanvas.setPointerCapture(event.pointerId);
}

function onEditPointerMove(event) {
  if (activeMode !== "edit") return;
  event.preventDefault();
  const point = canvasPoint(event, els.editCanvas);
  updateCanvasCursor(point);
  if (!dragState) return;
  event.preventDefault();

  const element = selectedElement();
  if (!element) return;
  const dx = ((point.x - dragState.startPoint.x) / dragState.frame.width) * 1000;
  const dy = ((point.y - dragState.startPoint.y) / dragState.frame.height) * 1000;
  element.bbox = dragBbox(dragState.startBbox, dragState.mode, dx, dy, els.lockAspect.checked, dragState.startRatio);
  updateEditedCaption();
}

function endEditDrag(event) {
  if (dragState && event.pointerId != null) {
    try {
      els.editCanvas.releasePointerCapture(event.pointerId);
    } catch {}
  }
  dragState = null;
}

function canvasPoint(event, canvas) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: event.clientX - rect.left,
    y: event.clientY - rect.top,
  };
}

function updateCanvasCursor(point) {
  const element = selectedElement();
  if (!element) {
    els.editCanvas.style.cursor = "default";
    return;
  }
  const rect = bboxToFramePixels(element.bbox, editFrame(editCanvasBounds()));
  const handle = hitHandle(point, rect);
  const cursors = {
    nw: "nwse-resize",
    se: "nwse-resize",
    ne: "nesw-resize",
    sw: "nesw-resize",
    n: "ns-resize",
    s: "ns-resize",
    e: "ew-resize",
    w: "ew-resize",
  };
  els.editCanvas.style.cursor = handle ? cursors[handle] : pointInRect(point, rect) ? "move" : "default";
}

function hitHandle(point, rect) {
  const threshold = 9;
  const points = handlePoints(rect.left, rect.top, rect.width, rect.height);
  const found = points.find((handle) => Math.abs(point.x - handle.x) <= threshold && Math.abs(point.y - handle.y) <= threshold);
  return found?.name || null;
}

function hitElement(point, rects, elements) {
  const order = layerOrder(elements);
  for (const index of order) {
    if (hiddenLayerIndexes.has(index)) continue;
    if (pointInRect(point, rects[index])) return index;
  }
  return -1;
}

function pointInRect(point, rect) {
  return point.x >= rect.left && point.x <= rect.left + rect.width && point.y >= rect.top && point.y <= rect.top + rect.height;
}

function dragBbox(startBbox, mode, dx, dy, lockAspect = false, aspectRatio = 1) {
  let [y1, x1, y2, x2] = startBbox;
  if (mode === "move") {
    const width = x2 - x1;
    const height = y2 - y1;
    x1 = clamp(x1 + dx, 0, 1000 - width);
    y1 = clamp(y1 + dy, 0, 1000 - height);
    x2 = x1 + width;
    y2 = y1 + height;
    return [Math.round(y1), Math.round(x1), Math.round(y2), Math.round(x2)];
  }
  if (mode.includes("n")) y1 += dy;
  if (mode.includes("s")) y2 += dy;
  if (mode.includes("w")) x1 += dx;
  if (mode.includes("e")) x2 += dx;
  if (lockAspect && mode !== "move") {
    [y1, x1, y2, x2] = lockBboxAspect([y1, x1, y2, x2], startBbox, mode, aspectRatio);
  }
  return normalizeBbox([y1, x1, y2, x2]);
}

function lockBboxAspect(bbox, startBbox, mode, aspectRatio) {
  let [y1, x1, y2, x2] = bbox;
  const [sy1, sx1, sy2, sx2] = startBbox;
  let width = Math.abs(x2 - x1);
  let height = Math.abs(y2 - y1);
  if (!width || !height) return bbox;
  if (mode === "n" || mode === "s") width = height * aspectRatio;
  else height = width / aspectRatio;

  if (mode.includes("w") && !mode.includes("e")) x1 = sx2 - width;
  else if (mode.includes("e") && !mode.includes("w")) x2 = sx1 + width;
  else {
    const centerX = (sx1 + sx2) / 2;
    x1 = centerX - width / 2;
    x2 = centerX + width / 2;
  }

  if (mode.includes("n") && !mode.includes("s")) y1 = sy2 - height;
  else if (mode.includes("s") && !mode.includes("n")) y2 = sy1 + height;
  else {
    const centerY = (sy1 + sy2) / 2;
    y1 = centerY - height / 2;
    y2 = centerY + height / 2;
  }
  return [y1, x1, y2, x2];
}

function normalizeBbox(bbox) {
  let [y1, x1, y2, x2] = bbox.map((value) => Math.round(value));
  y1 = clamp(y1, 0, 999);
  x1 = clamp(x1, 0, 999);
  y2 = clamp(y2, 1, 1000);
  x2 = clamp(x2, 1, 1000);
  if (y2 <= y1) y2 = clamp(y1 + 1, 1, 1000);
  if (x2 <= x1) x2 = clamp(x1 + 1, 1, 1000);
  return [y1, x1, y2, x2];
}

function bboxToPixels(bbox, displayWidth, displayHeight) {
  const [y1, x1, y2, x2] = bbox;
  const left = (x1 / 1000) * displayWidth;
  const top = (y1 / 1000) * displayHeight;
  const width = ((x2 - x1) / 1000) * displayWidth;
  const height = ((y2 - y1) / 1000) * displayHeight;
  return { left, top, width, height };
}

function bboxToFramePixels(bbox, frame) {
  const [y1, x1, y2, x2] = bbox;
  return {
    left: frame.left + (x1 / 1000) * frame.width,
    top: frame.top + (y1 / 1000) * frame.height,
    width: ((x2 - x1) / 1000) * frame.width,
    height: ((y2 - y1) / 1000) * frame.height,
  };
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url}`);
  return response.json();
}

function activateTab(name) {
  els.tabs.forEach((tab) => tab.classList.toggle("active", tab.dataset.tab === name));
  els.tabPanels.forEach((panel) => panel.classList.toggle("active", panel.id === `${name}Output`));
  drawBoxes();
}

function activateMode(name) {
  activeMode = name;
  els.modeTabs.forEach((tab) => tab.classList.toggle("active", tab.dataset.mode === name));
  els.modePanels.forEach((panel) => panel.classList.toggle("active", panel.id === `${name}Mode`));
  syncEditPanel();
  drawBoxes();
  drawEditCanvas();
}

function setStatus(message) {
  els.status.textContent = message;
}

async function copyPromptJson() {
  if (!current.caption) {
    setStatus("No caption JSON to copy.");
    return;
  }
  const text = JSON.stringify(current.caption, null, 2);
  try {
    await navigator.clipboard.writeText(text);
    setStatus("Prompt JSON copied.");
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    document.body.append(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
    setStatus("Prompt JSON copied.");
  }
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}
