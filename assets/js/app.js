const addModeButton = document.getElementById("add-mode");
const clearButton = document.getElementById("clear");
const extraModes = document.getElementById("extra-modes");
const modeToggle = document.getElementById("toggle-modes");
const audioToggle = document.getElementById("audio-toggle");
const hdrToggle = document.getElementById("hdr-toggle");
const deepColorToggle = document.getElementById("deep-color-toggle");
const dscToggle = document.getElementById("dsc-toggle");
const vrrToggle = document.getElementById("vrr-toggle");
const listedModesToggle = document.getElementById("listed-modes-toggle");
const output = document.getElementById("output");
const outputError = document.getElementById("output-error");
const resultPanel = document.getElementById("result");
const stats = document.getElementById("stats");
const modeReport = document.getElementById("mode-report");
const modeCount = document.getElementById("mode-count");
const capabilities = document.getElementById("capabilities");
const modeHeadings = document.getElementById("mode-headings");
const modeRates = document.getElementById("mode-rates");
const details = document.getElementById("details");
const hexOutput = document.getElementById("hex");
const inspectors = [
  [document.getElementById("toggle-details"), details],
  [document.getElementById("toggle-hex"), hexOutput],
];
const downloadButton = document.getElementById("download");
const copyHexButton = document.getElementById("copy-hex");
const notes = document.getElementById("notes");
const dropOverlay = document.getElementById("drop-overlay");
const importStatus = document.getElementById("import-status");
const modeTemplate = document.getElementById("mode-template");
const defaultRow = document.querySelector(".mode-row[data-default='true']");
const autoHints = {
  "deep-color": {
    mark: document.querySelector("[data-auto='deep-color']"),
    note: document.querySelector("[data-auto-note='deep-color']"),
  },
  dsc: {
    mark: document.querySelector("[data-auto='dsc']"),
    note: document.querySelector("[data-auto-note='dsc']"),
  },
};
const optionalHints = {
  dsc: {
    mark: document.querySelector("[data-note='dsc']"),
    note: document.querySelector("[data-note-body='dsc']"),
  },
  vrr: {
    mark: document.querySelector("[data-note='vrr']"),
    note: document.querySelector("[data-note-body='vrr']"),
  },
};

const { generateEdid, formatAspect, formatHex } = window.EdidCore || {};
const { parseEdid } = window.EdidImport || {};

let lastEdid = null;
let lastHex = "";
let multipleModes = false;
let dscUserOverride = false;
let deepColorUserOverride = false;
let deepColorAuto = false;
let dscAuto = false;
let fileDragDepth = 0;
let importRequest = 0;
const STORAGE_KEY = "edid-generator-state-v1";
const RESOLUTION_PRESETS = [
  { label: "8K", width: 7680, height: 4320 },
  { label: "4K", width: 3840, height: 2160 },
  { label: "1440p", width: 2560, height: 1440 },
  { label: "1080p", width: 1920, height: 1080 },
  { label: "720p", width: 1280, height: 720 },
];

function formatMode(mode) {
  return `${mode.width}x${mode.height}@${mode.refresh}Hz`;
}

function formatModes(modes) {
  return modes.map(formatMode).join(" ") || "None";
}

function formatMHz(mhz) {
  if (!Number.isFinite(mhz)) return "Unknown";
  const rounded = mhz >= 100 ? Math.round(mhz) : Math.round(mhz * 10) / 10;
  return `${rounded} MHz`;
}

function readRowValues(row) {
  if (!row) return null;
  const width = row.querySelector("[data-field='width']");
  const height = row.querySelector("[data-field='height']");
  const refresh = row.querySelector("[data-field='refresh']");
  return {
    width: width ? width.value : "",
    height: height ? height.value : "",
    refresh: refresh ? refresh.value : "",
  };
}

function applyRowValues(row, values) {
  if (!row || !values || typeof values !== "object") return;
  const width = row.querySelector("[data-field='width']");
  const height = row.querySelector("[data-field='height']");
  const refresh = row.querySelector("[data-field='refresh']");
  if (width && values.width !== undefined && values.width !== null && values.width !== "") {
    width.value = values.width;
  }
  if (height && values.height !== undefined && values.height !== null && values.height !== "") {
    height.value = values.height;
  }
  if (refresh && values.refresh !== undefined && values.refresh !== null && values.refresh !== "") {
    refresh.value = values.refresh;
  }
}

function hasAnyValue(values) {
  if (!values || typeof values !== "object") return false;
  return ["width", "height", "refresh"].some((key) => {
    const value = values[key];
    return value !== undefined && value !== null && String(value).trim() !== "";
  });
}

function saveState() {
  const state = {
    version: 1,
    defaultMode: readRowValues(defaultRow),
    extraModes: [...extraModes.querySelectorAll(".mode-row")]
      .map(readRowValues)
      .filter(hasAnyValue),
    options: {
      audio: audioToggle.checked,
      hdr: hdrToggle.checked,
      deepColor: deepColorToggle.checked,
      dsc: dscToggle ? dscToggle.checked : false,
      vrr: vrrToggle.checked,
      listedModesOnly: listedModesToggle ? listedModesToggle.checked : false,
    },
    deepColorUserOverride,
    dscUserOverride,
  };
  try {
    const storage = window.localStorage;
    if (!storage) return;
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn("Local storage error", err);
  }
}

function loadState() {
  let parsed = null;
  try {
    const storage = window.localStorage;
    if (!storage) return;
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return;
    parsed = JSON.parse(raw);
  } catch (err) {
    console.warn("Local storage error", err);
    return;
  }
  if (!parsed || typeof parsed !== "object") return;

  const options = parsed.options || {};
  if (typeof options.audio === "boolean") audioToggle.checked = options.audio;
  if (typeof options.hdr === "boolean") hdrToggle.checked = options.hdr;
  if (typeof options.deepColor === "boolean") deepColorToggle.checked = options.deepColor;
  if (typeof options.dsc === "boolean" && dscToggle) dscToggle.checked = options.dsc;
  if (typeof options.vrr === "boolean") vrrToggle.checked = options.vrr;
  if (typeof options.listedModesOnly === "boolean" && listedModesToggle) {
    listedModesToggle.checked = options.listedModesOnly;
  }

  applyRowValues(defaultRow, parsed.defaultMode);
  if (defaultRow) wirePresetRow(defaultRow);

  extraModes.innerHTML = "";
  if (Array.isArray(parsed.extraModes)) {
    for (const values of parsed.extraModes) {
      if (!hasAnyValue(values)) continue;
      addModeRow(values);
    }
  }

  if (typeof parsed.deepColorUserOverride === "boolean") {
    deepColorUserOverride = parsed.deepColorUserOverride;
  } else {
    deepColorUserOverride = Boolean(
      hdrToggle.checked && deepColorToggle && !deepColorToggle.checked
    );
  }
  if (typeof parsed.dscUserOverride === "boolean") {
    dscUserOverride = parsed.dscUserOverride;
  }
}

function setAutoHint(key, enabled) {
  const hint = autoHints[key];
  if (!hint || !hint.mark || !hint.note) return;
  hint.mark.hidden = !enabled;
  hint.note.hidden = !enabled;
}

function setOptionalHint(key, enabled) {
  const hint = optionalHints[key];
  if (!hint || !hint.mark || !hint.note) return;
  hint.mark.hidden = !enabled;
  hint.note.hidden = !enabled;
}

function hasResolutionRefreshVariants(modes) {
  const byResolution = new Map();
  for (const mode of modes) {
    const key = `${mode.width}x${mode.height}`;
    if (!byResolution.has(key)) byResolution.set(key, new Set());
    byResolution.get(key).add(mode.refresh);
  }
  for (const refreshes of byResolution.values()) {
    if (refreshes.size > 1) return true;
  }
  return false;
}

function wirePresetRow(row) {
  const presetSelect = row.querySelector("[data-field='preset']");
  const widthInput = row.querySelector("[data-field='width']");
  const heightInput = row.querySelector("[data-field='height']");
  if (!presetSelect || !widthInput || !heightInput) return;

  const syncPresetSelect = () => {
    const width = Number(widthInput.value);
    const height = Number(heightInput.value);
    const match = RESOLUTION_PRESETS.find(
      (preset) => preset.width === width && preset.height === height
    );
    presetSelect.value = match ? `${match.width}x${match.height}` : "";
  };

  if (row.dataset.presetWired === "true") {
    syncPresetSelect();
    return;
  }

  row.dataset.presetWired = "true";
  presetSelect.addEventListener("change", () => {
    if (!presetSelect.value) return;
    const [width, height] = presetSelect.value.split("x").map(Number);
    if (!Number.isFinite(width) || !Number.isFinite(height)) return;
    widthInput.value = width;
    heightInput.value = height;
    syncPresetSelect();
    handleModeInput();
  });

  widthInput.addEventListener("input", syncPresetSelect);
  heightInput.addEventListener("input", syncPresetSelect);
  syncPresetSelect();
}

function addModeRow(values = {}) {
  const fragment = modeTemplate.content.cloneNode(true);
  const row = fragment.querySelector(".mode-row");
  if (values.width) row.querySelector("[data-field='width']").value = values.width;
  if (values.height) row.querySelector("[data-field='height']").value = values.height;
  if (values.refresh) row.querySelector("[data-field='refresh']").value = values.refresh;
  row.querySelector("[data-remove]").addEventListener("click", () => {
    const next = row.nextElementSibling || row.previousElementSibling;
    row.remove();
    handleModeInput();
    (next?.querySelector("[data-remove]") || addModeButton).focus();
  });
  wirePresetRow(row);
  extraModes.appendChild(fragment);
  extraModes.hidden = false;
  return row;
}

function syncModeToggle() {
  const count = extraModes.children.length;
  modeToggle.hidden = count < 2;
  if (modeToggle.hidden) {
    extraModes.hidden = false;
    return;
  }
  modeToggle.textContent = `Additional modes (${count})`;
  modeToggle.ariaExpanded = String(!extraModes.hidden);
}

function readModeRow(row) {
  const mode = {};
  for (const field of ["width", "height", "refresh"]) {
    const input = row.querySelector(`[data-field='${field}']`);
    const value = Number(input.value);
    if (!input.checkValidity() || !Number.isFinite(value) || value <= 0) return null;
    mode[field] = value;
  }
  return mode;
}

function readModesFromForm() {
  const defaultMode = readModeRow(defaultRow);
  if (!defaultMode) {
    return { error: "Enter a valid default mode using whole numbers within each field's limits." };
  }

  const extra = [...extraModes.querySelectorAll(".mode-row")].map(readModeRow);
  const invalidIndex = extra.indexOf(null);
  if (invalidIndex !== -1) {
    return {
      error: `Enter a valid additional mode (row ${invalidIndex + 1}) using whole numbers within each field's limits.`,
    };
  }

  return { defaultMode, extraModes: extra };
}

function normalizeModes(defaultMode, extraModes) {
  const seen = new Set();
  const warnings = [];

  const unique = [];
  const add = (mode) => {
    const key = `${mode.width}x${mode.height}@${mode.refresh}`;
    if (seen.has(key)) {
      warnings.push(`Duplicate mode removed: ${key}.`);
      return;
    }
    seen.add(key);
    unique.push(mode);
  };

  add(defaultMode);
  extraModes.forEach(add);

  return { modes: unique, warnings };
}

function renderOutput(result) {
  const { bytes, features, metadata, preferredMode } = result;
  const { displayId, hdmiVersion, vrrRange } = metadata;
  const clock = formatMHz(metadata.maxPixelClockKHz / 1000);
  const vrr = vrrRange ? `${vrrRange.min}–${vrrRange.max} Hz` : "Off";
  outputError.textContent = "";
  resultPanel.hidden = false;
  renderTestCard(preferredMode);
  renderFields(stats, [
    ["Link", hdmiVersion],
    ["Max clock", clock],
    ["Depth", features.deepColor ? "10-bit" : "8-bit"],
    ["VRR", vrr],
  ]);
  renderModeReport(result);

  let hasCta = false;
  for (let offset = 128; offset < bytes.length; offset += 128) {
    if (bytes[offset] === 0x02) hasCta = true;
  }
  renderFields(details, [
    ["EDID", `${bytes[18]}.${bytes[19]}`],
    ["CTA-861", hasCta ? "On" : "Off"],
    ["DisplayID", displayId ? "On" : "Off"],
    ["Timing", "CVT (auto RB)"],
    ["Preferred timing", formatMode(preferredMode)],
    ["CTA modes", formatModes(result.advertisedModes)],
    ["DisplayID modes", displayId ? formatModes(displayId.modes) : "Not needed"],
    ["HDMI link", hdmiVersion],
    ["Max TMDS", formatMHz(metadata.maxTmdsHfMhz ?? metadata.maxTmdsHdmiMhz)],
    ["Max dot clock", clock],
    ["FRL", metadata.frlRate || "Not advertised"],
    ["Audio", features.audio ? "On" : "Off"],
    ["HDR10", features.hdr ? "On" : "Off"],
    ["10-bit color", features.deepColor ? "On" : "Off"],
    ["DSC", metadata.dscEnabled ? "On" : metadata.dscRequired ? "Off (4:2:0)" : "Off"],
    ["VRR", vrr],
    ["Inferred modes", features.listedModesOnly ? "Reduced (no GTF)" : "Expanded (GTF)"],
  ]);
  notes.textContent = result.warnings.join("\n");
  setOutputBytes(bytes);
}

function renderTestCard({ width, height, refresh }) {
  document.getElementById("aspect-ratio").textContent = `PREFERRED / ${formatAspect(width, height)}`;
  document.getElementById("preferred-width").textContent = width;
  document.getElementById("preferred-height").textContent = height;
  document.getElementById("preferred-refresh").textContent = refresh;
}

function renderFields(container, fields) {
  container.textContent = "";
  for (const [label, value] of fields) {
    const row = document.createElement("div");
    const term = document.createElement("dt");
    const description = document.createElement("dd");
    term.textContent = label;
    description.textContent = value;
    row.append(term, description);
    container.appendChild(row);
  }
}

function renderModeReport({ advertisedModes, metadata, preferredMode, features, bytes }) {
  const seen = new Set();
  const rows = new Map();
  const sources = new Set();
  function add(mode, source) {
    const key = formatMode(mode);
    if (seen.has(key)) return;
    seen.add(key);
    sources.add(source);
    const resolution = `${mode.width} × ${mode.height}`;
    if (!rows.has(resolution)) rows.set(resolution, { "CTA-861": [], DisplayID: [], Base: [] });
    rows.get(resolution)[source].push(mode.refresh);
  }
  for (const mode of advertisedModes) add(mode, "CTA-861");
  for (const mode of metadata.displayId?.modes || []) add(mode, "DisplayID");
  // A fallback preferred timing may not be among the requested modes in either extension.
  add(preferredMode, "Base");

  if (multipleModes !== (seen.size > 1)) {
    multipleModes = seen.size > 1;
    modeReport.open = multipleModes;
  }
  modeCount.textContent = `${seen.size} ${seen.size === 1 ? "mode" : "modes"}`;
  modeCount.title = `${bytes.length} bytes · ${bytes.length / 128} blocks`;
  capabilities.textContent = [
    features.audio && "LPCM",
    features.hdr && "HDR10",
    features.dsc && "DSC",
    features.listedModesOnly && "Reduced modes",
  ].filter(Boolean).join(" · ");

  modeHeadings.textContent = "";
  modeHeadings.appendChild(tableCell("th", "Resolution"));
  for (const source of sources) modeHeadings.appendChild(tableCell("th", `${source} (Hz)`));
  modeRates.textContent = "";
  for (const [resolution, rates] of rows) {
    const row = document.createElement("tr");
    const heading = tableCell("th", resolution);
    heading.scope = "row";
    row.appendChild(heading);
    for (const source of sources) {
      const sorted = rates[source].sort((a, b) => a - b);
      row.appendChild(tableCell("td", sorted.join(", ") || "—"));
    }
    modeRates.appendChild(row);
  }
}

function tableCell(tag, text) {
  const cell = document.createElement(tag);
  cell.textContent = text;
  return cell;
}

function renderStatus(message) {
  resultPanel.hidden = true;
  outputError.textContent = message;
  details.textContent = "";
  notes.textContent = "";
  showInspector(null);
  setOutputBytes(null);
}

function setOutputBytes(bytes) {
  lastEdid = bytes;
  lastHex = bytes ? formatHex(bytes) : "";
  hexOutput.textContent = lastHex;
  copyHexButton.textContent = "Copy hex";
  downloadButton.disabled = !bytes;
  copyHexButton.disabled = !bytes;
  for (const [button] of inspectors) button.disabled = !bytes;
}

function showInspector(selected) {
  for (const [button, panel] of inspectors) {
    panel.hidden = panel !== selected;
    button.ariaExpanded = String(!panel.hidden);
  }
}

function handleGenerate() {
  syncClearButton();
  syncModeToggle();

  if (!generateEdid || !formatAspect || !formatHex) {
    renderStatus("EDID engine not loaded.");
    return;
  }

  const { defaultMode, extraModes, error } = readModesFromForm();
  if (error) {
    renderStatus(error);
    setOptionalHint("dsc", false);
    setOptionalHint("vrr", false);
    saveState();
    return;
  }

  const normalized = normalizeModes(defaultMode, extraModes);
  const settings = {
    defaultMode,
    modes: normalized.modes,
    audio: audioToggle.checked,
    hdr: hdrToggle.checked,
    deepColor: deepColorToggle.checked,
    dsc: dscToggle ? dscToggle.checked : false,
    vrr: vrrToggle.checked,
    listedModesOnly: listedModesToggle ? listedModesToggle.checked : false,
  };
  let result = generateEdid(settings);

  if (result.metadata && !result.metadata.dscRequired) {
    dscAuto = false;
  }
  if (dscToggle && !dscUserOverride && result.metadata) {
    const shouldEnableDsc = Boolean(result.metadata.dscRequired);
    if (dscToggle.checked !== shouldEnableDsc) {
      dscToggle.checked = shouldEnableDsc;
      settings.dsc = shouldEnableDsc;
      result = generateEdid(settings);
    }
    dscAuto = shouldEnableDsc;
  }

  result.warnings.unshift(...normalized.warnings);
  renderOutput(result);
  setAutoHint("dsc", dscAuto);
  setOptionalHint(
    "dsc",
    Boolean(dscToggle && dscToggle.checked && result.metadata && !result.metadata.dscRequired)
  );
  const vrrVariants = hasResolutionRefreshVariants(normalized.modes);
  setOptionalHint("vrr", Boolean(vrrToggle.checked && !vrrVariants));
  syncClearButton();
  saveState();
}

async function importFile(file, request) {
  try {
    if (!parseEdid) throw new Error("EDID importer not loaded.");
    if (file.size < 128 || file.size > 32768 || file.size % 128 !== 0) {
      throw new Error("Expected a binary EDID file containing 128-byte blocks (up to 32 KiB).");
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (request !== importRequest) return;
    const { settings, warnings } = parseEdid(bytes);

    applyRowValues(defaultRow, settings.defaultMode);
    wirePresetRow(defaultRow);
    extraModes.innerHTML = "";
    for (const mode of settings.modes) {
      if (formatMode(mode) !== formatMode(settings.defaultMode)) addModeRow(mode);
    }
    audioToggle.checked = settings.audio;
    hdrToggle.checked = settings.hdr;
    deepColorToggle.checked = settings.deepColor;
    vrrToggle.checked = settings.vrr;
    dscToggle.checked = settings.dsc;
    listedModesToggle.checked = settings.listedModesOnly;
    deepColorUserOverride = settings.hdr;
    dscUserOverride = true;
    deepColorAuto = false;
    dscAuto = false;
    setAutoHint("deep-color", false);
    handleGenerate();

    showImportStatus(`Imported ${file.name}${warnings.length ? " with warnings" : ""}.`, warnings);
  } catch (err) {
    if (request !== importRequest) return;
    showImportStatus(`Could not import ${file.name}: ${err.message}`);
  }
}

function syncClearButton() {
  const modeChanged = ["width", "height", "refresh"].some((field) => {
    const input = defaultRow.querySelector(`[data-field='${field}']`);
    return Number(input.value) !== Number(input.defaultValue);
  });
  const optionsChanged = [audioToggle, hdrToggle, deepColorToggle, dscToggle, vrrToggle, listedModesToggle]
    .some((toggle) => toggle.checked !== toggle.defaultChecked);
  clearButton.hidden = !modeChanged && !optionsChanged && !extraModes.querySelector(".mode-row")
    && !deepColorUserOverride && !dscUserOverride;
}

function clearConfiguration() {
  // A pending file read must not replace the fresh configuration.
  importRequest += 1;
  setFileDrag(false);
  extraModes.innerHTML = "";
  for (const field of ["width", "height", "refresh"]) {
    const input = defaultRow.querySelector(`[data-field='${field}']`);
    input.value = input.defaultValue;
  }
  wirePresetRow(defaultRow);
  for (const toggle of [audioToggle, hdrToggle, deepColorToggle, dscToggle, vrrToggle, listedModesToggle]) {
    toggle.checked = toggle.defaultChecked;
  }
  deepColorUserOverride = false;
  dscUserOverride = false;
  deepColorAuto = false;
  dscAuto = false;
  syncDeepColorToggle();
  handleGenerate();
  showImportStatus("Configuration cleared. Defaults restored.");
  defaultRow.querySelector("[data-field='width']").focus();
}

function showImportStatus(message, warnings) {
  importStatus.textContent = "";
  const headline = document.createElement("strong");
  headline.textContent = message;
  if (warnings?.length) {
    const details = document.createElement("details");
    details.className = "import-details";
    const heading = document.createElement("summary");
    heading.appendChild(headline);
    const diagnostics = document.createElement("div");
    diagnostics.className = "import-warnings";
    diagnostics.textContent = warnings.join("\n");
    details.append(heading, diagnostics);
    importStatus.appendChild(details);
  } else {
    importStatus.appendChild(headline);
  }
  importStatus.hidden = false;
}

function isFileDrag(event) {
  return Array.from(event.dataTransfer?.types || []).includes("Files");
}

function setFileDrag(active) {
  document.body.classList.toggle("file-drag", active);
  dropOverlay.hidden = !active;
  if (!active) fileDragDepth = 0;
}

document.addEventListener("dragenter", (event) => {
  if (!isFileDrag(event)) return;
  event.preventDefault();
  fileDragDepth += 1;
  setFileDrag(true);
});

document.addEventListener("dragover", (event) => {
  if (!isFileDrag(event)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "copy";
  setFileDrag(true);
});

document.addEventListener("dragleave", () => {
  if (fileDragDepth > 0) fileDragDepth -= 1;
  if (!fileDragDepth) setFileDrag(false);
});

document.addEventListener("drop", (event) => {
  setFileDrag(false);
  if (!isFileDrag(event)) return;
  event.preventDefault();
  const request = ++importRequest;
  const files = event.dataTransfer.files;
  if (files.length !== 1) {
    showImportStatus("Drop one binary EDID file at a time. Configurator values are unchanged.");
    return;
  }
  importFile(files[0], request);
});

document.addEventListener("dragend", () => setFileDrag(false));
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") setFileDrag(false);
});
window.addEventListener("blur", () => setFileDrag(false));
document.addEventListener("visibilitychange", () => {
  if (document.hidden) setFileDrag(false);
});

clearButton.addEventListener("click", clearConfiguration);

addModeButton.addEventListener("click", () => {
  const row = addModeRow();
  handleModeInput();
  row.querySelector("[data-field='preset']").focus();
});

modeToggle.addEventListener("click", () => {
  extraModes.hidden = !extraModes.hidden;
  syncModeToggle();
});

for (const [button, panel] of inspectors) {
  button.addEventListener("click", () => showInspector(panel.hidden ? panel : null));
}

function syncStickyOutput() {
  output.classList.toggle("fits", output.offsetHeight + 48 <= window.innerHeight);
}

new ResizeObserver(syncStickyOutput).observe(output);
window.addEventListener("resize", syncStickyOutput);

copyHexButton.addEventListener("click", async () => {
  const hex = lastHex;
  if (!hex) return;
  try {
    await navigator.clipboard.writeText(hex);
    if (hex !== lastHex) return;
    copyHexButton.textContent = "Copied";
    setTimeout(() => {
      copyHexButton.textContent = "Copy hex";
    }, 1200);
  } catch (err) {
    console.warn("Clipboard error", err);
  }
});

downloadButton.addEventListener("click", () => {
  if (!lastEdid) return;
  const blob = new Blob([lastEdid], { type: "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "edid.bin";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
});

function syncDeepColorToggle() {
  if (!hdrToggle.checked) {
    deepColorUserOverride = false;
    deepColorAuto = false;
    setAutoHint("deep-color", false);
    return;
  }
  deepColorAuto = !deepColorUserOverride;
  if (deepColorAuto && !deepColorToggle.checked) {
    deepColorToggle.checked = true;
  }
  setAutoHint("deep-color", deepColorAuto);
}

function handleModeInput() {
  handleGenerate();
}

function handleOptionChange() {
  handleGenerate();
}

hdrToggle.addEventListener("change", () => {
  syncDeepColorToggle();
  handleOptionChange();
});
audioToggle.addEventListener("change", handleOptionChange);
deepColorToggle.addEventListener("change", () => {
  deepColorUserOverride = hdrToggle.checked;
  deepColorAuto = false;
  setAutoHint("deep-color", false);
  handleOptionChange();
});
if (dscToggle) {
  dscToggle.addEventListener("change", () => {
    dscUserOverride = true;
    dscAuto = false;
    setAutoHint("dsc", false);
    setOptionalHint("dsc", false);
    handleOptionChange();
  });
}
vrrToggle.addEventListener("change", handleOptionChange);
if (listedModesToggle) {
  listedModesToggle.addEventListener("change", handleOptionChange);
}
if (defaultRow) {
  defaultRow.addEventListener("input", handleModeInput);
  wirePresetRow(defaultRow);
}
extraModes.addEventListener("input", handleModeInput);
loadState();
syncDeepColorToggle();

handleGenerate();
