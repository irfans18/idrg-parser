import {
  DEFAULT_OUTPUT_HEADER,
  DEFAULT_OUTPUT_HEADER_NO_PTD,
  defaultOutputHeader,
  parseMdcTsv,
} from "./parser.js";

const inputEl = document.getElementById("input");
const outputEl = document.getElementById("output");
const warningsEl = document.getElementById("warnings");
const statsEl = document.getElementById("stats");
const fileInput = document.getElementById("file-input");
const copyBtn = document.getElementById("copy-btn");
const downloadBtn = document.getElementById("download-btn");
const clearBtn = document.getElementById("clear-btn");
const sampleBtn = document.getElementById("sample-btn");
const copyStatus = document.getElementById("copy-status");
const headerFields = document.getElementById("header-fields");
const headerResetBtn = document.getElementById("header-reset-btn");
const includePtdEl = document.getElementById("include-ptd");
const hasInputHeaderEl = document.getElementById("has-input-header");
const inputHintEl = document.getElementById("input-hint");

const PLACEHOLDER_WITH_PTD_HEADER =
  "Paste mdc21.tsv here\nPTD\tICD9CM\tICD9CM_DESC\n2\tPDC P15KH Peripheral Angioplasty Proc.\t\n2\t39.50\tAngioplasty...";
const PLACEHOLDER_WITH_PTD_NO_HEADER =
  "Paste TSV with PTD, no header row\n2\tPDC P15KH Peripheral Angioplasty Proc.\t\n2\t39.50\tAngioplasty...";
const PLACEHOLDER_NO_PTD_HEADER =
  "Paste TSV without PTD\nICD9CM\tICD9CM_DESC\nPDC P15KH Peripheral Angioplasty Proc.\t\n39.50\tAngioplasty...";
const PLACEHOLDER_NO_PTD_NO_HEADER =
  "Paste TSV without PTD or header\nPDC P15KH Peripheral Angioplasty Proc.\t\n39.50\tAngioplasty...";

/** @type {string} */
let lastTsv = "";
/** @type {ReturnType<typeof setTimeout> | null} */
let debounceTimer = null;

/** @returns {boolean} */
function includePtd() {
  return includePtdEl.checked;
}

/** @returns {boolean} */
function hasInputHeader() {
  return hasInputHeaderEl.checked;
}

/** @returns {HTMLInputElement[]} */
function headerInputs() {
  return Array.from(headerFields.querySelectorAll("input[data-header-index]"));
}

/** @returns {string[]} */
function readOutputHeader() {
  const withPtd = includePtd();
  const values = defaultOutputHeader(withPtd);
  for (const input of headerInputs()) {
    if (input.closest("[data-ptd-field]") && !withPtd) continue;
    const attr = withPtd ? "withPtdIndex" : "noPtdIndex";
    const i = Number(input.dataset[attr]);
    if (Number.isInteger(i) && i >= 0 && i < values.length) {
      values[i] = input.value;
    }
  }
  return values;
}

function syncHeaderUi() {
  const withPtd = includePtd();
  headerFields.classList.toggle("no-ptd", !withPtd);

  for (const field of headerFields.querySelectorAll("[data-ptd-field]")) {
    field.hidden = !withPtd;
    const input = field.querySelector("input");
    if (input) input.disabled = !withPtd;
  }

  for (const label of headerFields.querySelectorAll("[data-col-label]")) {
    label.textContent = withPtd ? label.dataset.withPtd : label.dataset.noPtd;
  }

  const withHeader = hasInputHeader();
  inputHintEl.textContent = withPtd
    ? withHeader
      ? "PTD · ICD9CM · ICD9CM_DESC"
      : "PTD · ICD9CM · ICD9CM_DESC (no header)"
    : withHeader
      ? "ICD9CM · ICD9CM_DESC"
      : "ICD9CM · ICD9CM_DESC (no header)";

  if (withPtd) {
    inputEl.placeholder = withHeader
      ? PLACEHOLDER_WITH_PTD_HEADER
      : PLACEHOLDER_WITH_PTD_NO_HEADER;
  } else {
    inputEl.placeholder = withHeader
      ? PLACEHOLDER_NO_PTD_HEADER
      : PLACEHOLDER_NO_PTD_NO_HEADER;
  }
}

function resetOutputHeader() {
  const defaults = includePtd() ? DEFAULT_OUTPUT_HEADER : DEFAULT_OUTPUT_HEADER_NO_PTD;
  for (const input of headerInputs()) {
    if (input.closest("[data-ptd-field]") && !includePtd()) continue;
    const attr = includePtd() ? "withPtdIndex" : "noPtdIndex";
    const i = Number(input.dataset[attr]);
    if (Number.isInteger(i) && i >= 0 && i < defaults.length) {
      input.value = defaults[i];
    }
  }
  // Keep PTD field in sync with its default when visible
  if (includePtd()) {
    const ptdInput = headerFields.querySelector("[data-ptd-field] input");
    if (ptdInput) ptdInput.value = DEFAULT_OUTPUT_HEADER[0];
  }
  runParse();
}

function renderStats(stats) {
  statsEl.innerHTML = `
    <li><span class="label">Clusters</span><span class="value">${stats.clusterHeaders}</span></li>
    <li><span class="label">Procedures in</span><span class="value">${stats.procedureRows}</span></li>
    <li><span class="label">Rows out</span><span class="value">${stats.outputRows}</span></li>
    <li><span class="label">Empty clusters</span><span class="value">${stats.emptyClusters.length}</span></li>
  `;
}

function renderWarnings(warnings) {
  if (!warnings.length) {
    warningsEl.innerHTML = `<p class="ok">No issues detected.</p>`;
    warningsEl.hidden = false;
    return;
  }

  warningsEl.innerHTML = warnings
    .map(
      (w) =>
        `<p class="msg ${w.level}"><span class="badge">${w.level}</span>${escapeHtml(
          w.message
        )}</p>`
    )
    .join("");
  warningsEl.hidden = false;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function runParse() {
  const result = parseMdcTsv(inputEl.value, {
    outputHeader: readOutputHeader(),
    includePtd: includePtd(),
    hasInputHeader: hasInputHeader(),
  });
  lastTsv = result.tsv;
  outputEl.value = result.tsv;
  renderStats(result.stats);
  renderWarnings(result.warnings);
  copyBtn.disabled = !result.rows.length;
  downloadBtn.disabled = !result.rows.length;
}

function scheduleParse() {
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(runParse, 120);
}

async function copyOutput() {
  if (!lastTsv.trim()) return;

  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(lastTsv);
    } else {
      outputEl.focus();
      outputEl.select();
      document.execCommand("copy");
    }
    showCopyStatus("Copied to clipboard");
  } catch {
    outputEl.focus();
    outputEl.select();
    showCopyStatus("Select all — press ⌘/Ctrl+C", true);
  }
}

function showCopyStatus(message, isError = false) {
  copyStatus.textContent = message;
  copyStatus.classList.toggle("error", isError);
  copyStatus.classList.add("visible");
  setTimeout(() => copyStatus.classList.remove("visible"), 2200);
}

function downloadTsv() {
  if (!lastTsv.trim()) return;
  const blob = new Blob([lastTsv], { type: "text/tab-separated-values;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "mdc_cleaned.tsv";
  a.click();
  URL.revokeObjectURL(url);
}

function clearAll() {
  inputEl.value = "";
  outputEl.value = "";
  lastTsv = "";
  fileInput.value = "";
  runParse();
  inputEl.focus();
}

async function loadSample() {
  try {
    const res = await fetch("./samples/mdc21.tsv");
    if (!res.ok) throw new Error("sample missing");
    let text = await res.text();
    if (!includePtd()) text = stripPtdColumn(text);
    if (!hasInputHeader()) text = stripFirstNonEmptyLine(text);
    inputEl.value = text;
    runParse();
  } catch {
    // Inline fallback matching repo sample
    let text = `PTD\tICD9CM\tICD9CM_DESC
2\tPDC P15KH Peripheral Angioplasty Proc.\t
2\t39.50\tAngioplasty or atherectomy of other non-coronary vessel(s)
2\tPDC P15KP Coronary Angioplasty Proc.\t
2\t00.66\tPercutaneous transluminal coronary angioplasty [PTCA] or coronary atherectomy
2\t36.09\tOther removal of coronary artery obstruction
2\tPDC P15LA Blood Vessel Proc.\t
2\t37.64\tRemoval of external heart assist system(s) or device(s)
2\t38.10\tEndarterectomy, unspecified site
2\t38.13\tEndarterectomy, upper limb vessels
2\t38.18\tEndarterectomy, lower limb arteries
2\t38.30\tResection of vessel with anastomosis, unspecified site
`;
    if (!includePtd()) text = stripPtdColumn(text);
    if (!hasInputHeader()) text = stripFirstNonEmptyLine(text);
    inputEl.value = text;
    runParse();
  }
}

/**
 * Drop the leading PTD column from sample TSV for no-PTD mode.
 * @param {string} text
 * @returns {string}
 */
function stripPtdColumn(text) {
  return text
    .split(/\r?\n/)
    .map((line) => {
      if (!line.trim()) return line;
      const tab = line.indexOf("\t");
      return tab === -1 ? line : line.slice(tab + 1);
    })
    .join("\n");
}

/**
 * Drop the first non-empty line (column header) from sample TSV.
 * @param {string} text
 * @returns {string}
 */
function stripFirstNonEmptyLine(text) {
  const lines = text.split(/\r?\n/);
  const idx = lines.findIndex((line) => line.trim() !== "");
  if (idx === -1) return text;
  lines.splice(idx, 1);
  return lines.join("\n");
}

function onFile(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    inputEl.value = String(reader.result || "");
    runParse();
  };
  reader.readAsText(file);
}

function onIncludePtdChange() {
  syncHeaderUi();
  runParse();
}

function onHasInputHeaderChange() {
  syncHeaderUi();
  runParse();
}

inputEl.addEventListener("input", scheduleParse);
inputEl.addEventListener("paste", () => setTimeout(runParse, 0));
headerFields.addEventListener("input", scheduleParse);
headerResetBtn.addEventListener("click", resetOutputHeader);
includePtdEl.addEventListener("change", onIncludePtdChange);
hasInputHeaderEl.addEventListener("change", onHasInputHeaderChange);
fileInput.addEventListener("change", onFile);
copyBtn.addEventListener("click", copyOutput);
downloadBtn.addEventListener("click", downloadTsv);
clearBtn.addEventListener("click", clearAll);
sampleBtn.addEventListener("click", loadSample);

// Keyboard shortcut: Cmd/Ctrl+Enter to re-parse, Cmd/Ctrl+Shift+C to copy
document.addEventListener("keydown", (e) => {
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key === "Enter") {
    e.preventDefault();
    runParse();
  }
  if (mod && e.shiftKey && (e.key === "c" || e.key === "C")) {
    e.preventDefault();
    copyOutput();
  }
});

syncHeaderUi();
runParse();
