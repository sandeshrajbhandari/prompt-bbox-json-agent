const STORAGE_KEYS = {
  apiKey: "promptBbox.apiKey",
  modelId: "promptBbox.modelId",
  thinkingLevel: "promptBbox.thinkingLevel",
  recent: "promptBbox.recent.v1",
};

const MAX_RECENT = 10;
const MAX_IMAGE_SIDE = 1600;
const COLORS = ["#ef4444", "#2563eb", "#16a34a", "#d97706", "#7c3aed", "#0891b2", "#be123c", "#4d7c0f"];

const EXAMPLES = [
  {
    id: "mango",
    name: "Mango Sago Social",
    imageUrl: "mango-sago-poster-design.webp",
    jsonUrl: "mango-sago-bboxes.json",
    promptUrl: "mango-sago-poster-design.txt",
  },
  {
    id: "flow",
    name: "Flow Poster",
    imageUrl: "cat-poster.webp",
    jsonUrl: "cat-poster-bboxes.json",
    promptUrl: null,
  },
];

const els = {
  apiKey: document.querySelector("#apiKey"),
  toggleKey: document.querySelector("#toggleKey"),
  modelId: document.querySelector("#modelId"),
  thinkingLevel: document.querySelector("#thinkingLevel"),
  runButton: document.querySelector("#runButton"),
  status: document.querySelector("#status"),
  examples: document.querySelector("#examples"),
  recentList: document.querySelector("#recentList"),
  clearRecent: document.querySelector("#clearRecent"),
  dropZone: document.querySelector("#dropZone"),
  fileInput: document.querySelector("#fileInput"),
  pickFile: document.querySelector("#pickFile"),
  previewImage: document.querySelector("#previewImage"),
  canvas: document.querySelector("#bboxCanvas"),
  promptOutput: document.querySelector("#promptOutput"),
  jsonOutput: document.querySelector("#jsonOutput"),
  rawOutput: document.querySelector("#rawOutput"),
  tabs: document.querySelectorAll(".tab"),
  tabPanels: document.querySelectorAll(".tab-panel"),
};

let current = null;
let recent = [];

init();

function init() {
  els.apiKey.value = localStorage.getItem(STORAGE_KEYS.apiKey) || "";
  els.modelId.value = localStorage.getItem(STORAGE_KEYS.modelId) || els.modelId.value;
  els.thinkingLevel.value = localStorage.getItem(STORAGE_KEYS.thinkingLevel) || els.thinkingLevel.value;
  recent = readRecent();

  bindEvents();
  renderExamples();
  renderRecent();
  loadExample(EXAMPLES[0]);
}

function bindEvents() {
  els.apiKey.addEventListener("input", () => localStorage.setItem(STORAGE_KEYS.apiKey, els.apiKey.value.trim()));
  els.modelId.addEventListener("input", () => localStorage.setItem(STORAGE_KEYS.modelId, els.modelId.value.trim()));
  els.thinkingLevel.addEventListener("change", () => localStorage.setItem(STORAGE_KEYS.thinkingLevel, els.thinkingLevel.value));

  els.toggleKey.addEventListener("click", () => {
    const visible = els.apiKey.type === "text";
    els.apiKey.type = visible ? "password" : "text";
    els.toggleKey.title = visible ? "Show API key" : "Hide API key";
    els.toggleKey.setAttribute("aria-label", els.toggleKey.title);
  });

  els.pickFile.addEventListener("click", () => els.fileInput.click());
  els.fileInput.addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (file) await loadFile(file);
    els.fileInput.value = "";
  });

  ["dragenter", "dragover"].forEach((eventName) => {
    els.dropZone.addEventListener(eventName, (event) => {
      event.preventDefault();
      els.dropZone.classList.add("dragging");
    });
  });

  ["dragleave", "drop"].forEach((eventName) => {
    els.dropZone.addEventListener(eventName, (event) => {
      event.preventDefault();
      els.dropZone.classList.remove("dragging");
    });
  });

  els.dropZone.addEventListener("drop", async (event) => {
    const file = [...event.dataTransfer.files].find((item) => item.type.startsWith("image/"));
    if (file) await loadFile(file);
  });

  document.addEventListener("paste", async (event) => {
    const file = [...event.clipboardData.items]
      .find((item) => item.type.startsWith("image/"))
      ?.getAsFile();
    if (file) await loadFile(file);
  });

  els.runButton.addEventListener("click", runModel);
  els.clearRecent.addEventListener("click", () => {
    recent = [];
    writeRecent();
    renderRecent();
  });

  els.previewImage.addEventListener("load", drawBoxes);
  window.addEventListener("resize", drawBoxes);

  els.tabs.forEach((tab) => {
    tab.addEventListener("click", () => activateTab(tab.dataset.tab));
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
      <span><strong>${escapeHtml(example.name)}</strong><span>Bundled example</span></span>
    `;
    button.addEventListener("click", () => loadExample(example));
    els.examples.append(button);
  });
}

function renderRecent() {
  els.recentList.innerHTML = "";
  if (!recent.length) {
    const empty = document.createElement("p");
    empty.className = "empty";
    empty.textContent = "No recent runs yet.";
    els.recentList.append(empty);
    return;
  }

  recent.forEach((item) => {
    const button = document.createElement("button");
    button.className = "thumb-button";
    button.type = "button";
    const date = new Date(item.createdAt).toLocaleString();
    button.innerHTML = `
      <img alt="" src="${item.imageDataUrl}">
      <span><strong>${escapeHtml(item.name)}</strong><span>${escapeHtml(date)}</span></span>
    `;
    button.addEventListener("click", () => setCurrent(item));
    els.recentList.append(button);
  });
}

async function loadExample(example) {
  setStatus(`Loading ${example.name}...`);
  const [bboxData, promptText] = await Promise.all([
    fetchJson(example.jsonUrl),
    example.promptUrl ? fetchText(example.promptUrl) : Promise.resolve(""),
  ]);

  setCurrent({
    id: example.id,
    name: example.name,
    imageDataUrl: example.imageUrl,
    mimeType: "image/webp",
    bboxData,
    rawText: JSON.stringify(bboxData, null, 2),
    promptText: promptText || promptFromBboxes(bboxData),
    createdAt: Date.now(),
    isExample: true,
  });
  setStatus("Example loaded.");
}

async function loadFile(file) {
  setStatus("Preparing image...");
  const prepared = await prepareImage(file);
  setCurrent({
    id: crypto.randomUUID(),
    name: file.name || "Pasted image",
    imageDataUrl: prepared.dataUrl,
    mimeType: prepared.mimeType,
    bboxData: null,
    rawText: "",
    promptText: "",
    createdAt: Date.now(),
    isExample: false,
  });
  setStatus("Image ready. Generate when you are set.");
}

function setCurrent(item) {
  current = item;
  els.previewImage.src = item.imageDataUrl;
  els.promptOutput.textContent = item.promptText || "";
  els.jsonOutput.textContent = item.bboxData ? JSON.stringify(item.bboxData, null, 2) : "";
  els.rawOutput.textContent = item.rawText || "";
  drawBoxes();
}

async function runModel() {
  if (!current) {
    setStatus("Choose or upload an image first.");
    return;
  }

  const apiKey = els.apiKey.value.trim();
  const modelId = els.modelId.value.trim();
  if (!apiKey) {
    setStatus("Add an API key first.");
    els.apiKey.focus();
    return;
  }
  if (!modelId) {
    setStatus("Add a model id first.");
    els.modelId.focus();
    return;
  }

  els.runButton.disabled = true;
  setStatus("Calling Gemini...");

  try {
    const response = await callGemini({
      apiKey,
      modelId,
      thinkingLevel: els.thinkingLevel.value,
      imageDataUrl: await ensureApiImage(current.imageDataUrl),
    });

    const rawText = readResponseText(response);
    const parsed = extractJson(rawText);
    validateResult(parsed);

    current = {
      ...current,
      bboxData: parsed,
      rawText,
      promptText: parsed.generated_prompt || promptFromBboxes(parsed),
      createdAt: Date.now(),
      isExample: false,
    };

    setCurrent(current);
    saveRecent(current);
    activateTab("prompt");
    setStatus("Done.");
  } catch (error) {
    console.error(error);
    els.rawOutput.textContent = error?.message || String(error);
    activateTab("raw");
    setStatus("Request failed. See Raw tab.");
  } finally {
    els.runButton.disabled = false;
  }
}

async function callGemini({ apiKey, modelId, thinkingLevel, imageDataUrl }) {
  const { mimeType, base64 } = splitDataUrl(imageDataUrl);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const body = {
    contents: [
      {
        parts: [
          { text: buildPrompt() },
          {
            inlineData: {
              mimeType,
              data: base64,
            },
          },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      thinkingConfig: {
        thinkingLevel,
      },
    },
  };

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(JSON.stringify(data, null, 2));
  }
  return data;
}

function buildPrompt() {
  return `You are a precise layout parser and prompt writer for graphic design images.

Return only valid JSON. Do not wrap it in markdown. Do not include commentary.

Analyze the image and output:
1. Bounding boxes with short labels for the major visible layout components.
2. A concise generated prompt suitable for recreating the design layout in an image model such as Ideogram.

Coordinate system:
- Use normalized image coordinates: [x0, y0, x1, y1].
- x=0 is left, x=1000 is right.
- y=0 is top, y=1000 is bottom.
- Use the full image bounds for portrait, square, and landscape images.

Element rules:
- Include prominent text blocks, logos, illustrations, product/object groups, badges, decorative bands, and important background layout shapes.
- Use "text" for any region whose main purpose is readable text, even if it sits in a banner, badge, button, or ribbon.
- Use "background_shape" only for important non-text layout shapes.
- Group repeated tiny decorative items when they operate as one design layer.
- For text, transcribe visible text if possible. Use null if unreadable.
- Do not invent hidden or implied elements.

Output schema:
{
  "image_summary": "one short sentence",
  "coordinate_space": "normalized_0_1000",
  "elements": [
    {
      "id": 1,
      "type": "text | object | logo | badge | decoration | background_shape",
      "label": "short label",
      "text": "visible text or null",
      "bbox": [0, 0, 100, 100],
      "notes": "brief visual note"
    }
  ],
  "generated_prompt": "A compact but specific design-generation prompt describing composition, style, color, typography, and placement."
}`;
}

function readResponseText(response) {
  const parts = response?.candidates?.[0]?.content?.parts || [];
  const text = parts.map((part) => part.text || "").join("\n").trim();
  if (!text) throw new Error("No text returned from model.");
  return text;
}

function extractJson(text) {
  const cleaned = text.trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start === -1 || end === -1 || end <= start) throw new Error("Model did not return JSON.");
    return JSON.parse(cleaned.slice(start, end + 1));
  }
}

function validateResult(data) {
  const allowedTypes = new Set(["text", "object", "logo", "badge", "decoration", "background_shape"]);
  if (data.coordinate_space !== "normalized_0_1000") throw new Error("Unexpected coordinate_space.");
  if (!Array.isArray(data.elements) || !data.elements.length) throw new Error("No elements returned.");

  data.elements.forEach((element, index) => {
    if (!allowedTypes.has(element.type)) throw new Error(`Invalid type on element ${index + 1}: ${element.type}`);
    if (!Array.isArray(element.bbox) || element.bbox.length !== 4) throw new Error(`Invalid bbox on element ${index + 1}.`);
    const [x0, y0, x1, y1] = element.bbox;
    if (![x0, y0, x1, y1].every((value) => Number.isFinite(value))) throw new Error(`Non-numeric bbox on element ${index + 1}.`);
    if (!(x0 >= 0 && y0 >= 0 && x1 <= 1000 && y1 <= 1000 && x0 < x1 && y0 < y1)) {
      throw new Error(`Out-of-range bbox on element ${index + 1}: ${element.bbox.join(", ")}`);
    }
  });
}

function drawBoxes() {
  const canvas = els.canvas;
  const image = els.previewImage;
  const data = current?.bboxData;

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

  if (!data?.elements?.length) return;

  ctx.lineWidth = Math.max(2, displayWidth / 420);
  ctx.font = "12px ui-sans-serif, system-ui, sans-serif";
  ctx.textBaseline = "top";

  data.elements.forEach((element, index) => {
    const color = COLORS[index % COLORS.length];
    const [x0, y0, x1, y1] = element.bbox;
    const left = (x0 / 1000) * displayWidth;
    const top = (y0 / 1000) * displayHeight;
    const width = ((x1 - x0) / 1000) * displayWidth;
    const height = ((y1 - y0) / 1000) * displayHeight;
    const label = `${element.id ?? index + 1} ${element.label || element.type}`;

    ctx.strokeStyle = color;
    ctx.strokeRect(left, top, width, height);

    const labelWidth = Math.min(ctx.measureText(label).width + 10, displayWidth - left - 4);
    const labelHeight = 20;
    const labelTop = Math.max(0, top - labelHeight);
    ctx.fillStyle = color;
    ctx.fillRect(left, labelTop, labelWidth, labelHeight);
    ctx.fillStyle = "white";
    ctx.fillText(label, left + 5, labelTop + 3, Math.max(20, labelWidth - 10));
  });
}

async function prepareImage(file) {
  const sourceDataUrl = await fileToDataUrl(file);
  return resizeDataUrl(sourceDataUrl, MAX_IMAGE_SIDE, "image/jpeg", 0.86);
}

async function ensureApiImage(imageDataUrl) {
  if (imageDataUrl.startsWith("data:")) return imageDataUrl;
  const blob = await fetch(imageDataUrl).then((response) => response.blob());
  const prepared = await prepareImage(new File([blob], "example.webp", { type: blob.type || "image/webp" }));
  return prepared.dataUrl;
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function resizeDataUrl(dataUrl, maxSide, mimeType, quality) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
      const width = Math.round(image.naturalWidth * scale);
      const height = Math.round(image.naturalHeight * scale);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image, 0, 0, width, height);
      resolve({ dataUrl: canvas.toDataURL(mimeType, quality), mimeType });
    };
    image.onerror = reject;
    image.src = dataUrl;
  });
}

function splitDataUrl(dataUrl) {
  const match = dataUrl.match(/^data:([^;]+);base64,(.*)$/);
  if (!match) throw new Error("Expected a base64 data URL.");
  return { mimeType: match[1], base64: match[2] };
}

function promptFromBboxes(data) {
  if (!data) return "";
  const pieces = data.elements
    .map((element) => {
      const text = element.text ? `, text "${element.text}"` : "";
      return `${element.label} (${element.type}) at [${element.bbox.join(", ")}]${text}: ${element.notes || ""}`;
    })
    .join("\n");
  return `${data.image_summary || "Graphic design layout."}\n\n${pieces}`;
}

function saveRecent(item) {
  if (!item.imageDataUrl.startsWith("data:")) return;
  const stored = {
    id: item.id || crypto.randomUUID(),
    name: item.name || "Image",
    imageDataUrl: item.imageDataUrl,
    mimeType: item.mimeType,
    bboxData: item.bboxData,
    rawText: item.rawText,
    promptText: item.promptText,
    createdAt: item.createdAt || Date.now(),
  };

  recent = [stored, ...recent.filter((entry) => entry.id !== stored.id)].slice(0, MAX_RECENT);
  writeRecent();
  renderRecent();
}

function readRecent() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEYS.recent) || "[]");
    return Array.isArray(parsed) ? parsed.slice(0, MAX_RECENT) : [];
  } catch {
    return [];
  }
}

function writeRecent() {
  try {
    localStorage.setItem(STORAGE_KEYS.recent, JSON.stringify(recent.slice(0, MAX_RECENT)));
  } catch (error) {
    recent = recent.slice(0, Math.max(0, recent.length - 1));
    localStorage.setItem(STORAGE_KEYS.recent, JSON.stringify(recent));
    setStatus("Recent storage was full, so the oldest item was removed.");
  }
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url}`);
  return response.json();
}

async function fetchText(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url}`);
  return response.text();
}

function activateTab(name) {
  els.tabs.forEach((tab) => tab.classList.toggle("active", tab.dataset.tab === name));
  els.tabPanels.forEach((panel) => panel.classList.toggle("active", panel.id === `${name}Output`));
}

function setStatus(message) {
  els.status.textContent = message;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
