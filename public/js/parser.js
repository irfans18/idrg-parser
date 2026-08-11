/**
 * MDC / PDC cluster TSV flattener.
 * Input columns (with PTD):  PTD | ICD9CM | ICD9CM_DESC
 * Input columns (no PTD):    ICD9CM | ICD9CM_DESC
 * Output columns (with PTD): PTD | Cluster_Code | Cluster_Description | ICD9CM_Code | ICD9CM_Description
 * Output columns (no PTD):   Cluster_Code | Cluster_Description | ICD9CM_Code | ICD9CM_Description
 *
 * Cluster header rows look like:  2\tPDC P15KH Peripheral Angioplasty Proc.\t
 *                                 1\tAX 15PBX Catheterization\t
 * Procedure rows look like:       2\t39.50\tAngioplasty or atherectomy...
 * Without PTD:                    PDC P15KH Peripheral Angioplasty Proc.\t
 *                                 39.50\tAngioplasty or atherectomy...
 */

/** Default cleaned TSV column names including PTD (override via options.outputHeader). */
export const DEFAULT_OUTPUT_HEADER = [
  "PTD",
  "Cluster_Code",
  "Cluster_Description",
  "ICD9CM_Code",
  "ICD9CM_Description",
];

/** Default cleaned TSV column names when PTD is omitted. */
export const DEFAULT_OUTPUT_HEADER_NO_PTD = [
  "Cluster_Code",
  "Cluster_Description",
  "ICD9CM_Code",
  "ICD9CM_Description",
];

/**
 * @param {boolean} [includePtd=false]
 * @returns {string[]}
 */
export function defaultOutputHeader(includePtd = false) {
  return includePtd ? [...DEFAULT_OUTPUT_HEADER] : [...DEFAULT_OUTPUT_HEADER_NO_PTD];
}

/**
 * Resolve output header names from an optional override list.
 * Empty/whitespace entries fall back to the matching default.
 * Extra entries beyond the expected column count are ignored; missing entries use defaults.
 * @param {string[]|null|undefined} override
 * @param {{ includePtd?: boolean }=} [options]
 * @returns {string[]}
 */
export function resolveOutputHeader(override, options = {}) {
  const includePtd = options.includePtd === true;
  const defaults = defaultOutputHeader(includePtd);
  if (!Array.isArray(override) || override.length === 0) {
    return defaults;
  }
  return defaults.map((fallback, i) => {
    const raw = override[i];
    if (raw == null) return fallback;
    const trimmed = String(raw).trim();
    return trimmed || fallback;
  });
}

/**
 * Matches cluster headers in the ICD9CM column:
 *   "PDC P15KH Peripheral Angioplasty Proc."
 *   "AX 15PBX Catheterization"
 * Description after the code is optional.
 */
const CLUSTER_HEADER_PATTERN = /^(?:PDC|AX)\s+(\S+)(?:\s+(.+))?$/i;

/**
 * Strip UTF-8 BOM and normalize line endings to \n.
 * @param {string} text
 * @returns {string}
 */
export function normalizeText(text) {
  if (typeof text !== "string") return "";
  return text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

/**
 * Split a single TSV line into cells (no quote support — domain data is unquoted).
 * Trailing empty cells from Excel are preserved up to the first 3 columns of interest.
 * @param {string} line
 * @returns {string[]}
 */
export function splitTsvLine(line) {
  return line.split("\t").map((cell) => cell.trim());
}

/**
 * Detect whether a row is the known input header.
 * @param {string[]} cells
 * @param {{ includePtd?: boolean }=} [options]
 * @returns {boolean}
 */
export function isInputHeader(cells, options = {}) {
  const includePtd = options.includePtd === true;
  if (includePtd) {
    if (cells.length < 2) return false;
    const a = (cells[0] || "").toUpperCase();
    const b = (cells[1] || "").toUpperCase();
    return a === "PTD" && (b === "ICD9CM" || b.startsWith("ICD"));
  }
  if (cells.length < 1) return false;
  const a = (cells[0] || "").toUpperCase();
  return a === "ICD9CM" || a.startsWith("ICD");
}

/**
 * Parse cluster header (PDC or AX) from the ICD9CM cell.
 * @param {string} icd9cmCell
 * @returns {{ code: string, description: string } | null}
 */
export function parsePdcCluster(icd9cmCell) {
  const match = String(icd9cmCell || "").trim().match(CLUSTER_HEADER_PATTERN);
  if (!match) return null;
  return {
    code: match[1].trim(),
    description: (match[2] || "").trim(),
  };
}

/**
 * Heuristic: ICD-9-CM procedure codes are typically numeric with optional dots
 * (e.g. 39.50, 00.66) and may include letter suffixes in some datasets.
 * @param {string} code
 * @returns {boolean}
 */
export function looksLikeIcd9CmCode(code) {
  const c = String(code || "").trim();
  if (!c) return false;
  if (CLUSTER_HEADER_PATTERN.test(c)) return false;
  // Common ICD-9-CM procedure forms: 00.66, 39.50, 36.09, V45.01-style rare
  return /^[0-9]{1,2}(\.[0-9]{1,2})?$/i.test(c) || /^[0-9A-Z]{1,5}(\.[0-9A-Z]{1,4})?$/i.test(c);
}

/**
 * Escape a cell for TSV output. Quotes when tabs/newlines/quotes are present.
 * @param {string|number|null|undefined} value
 * @returns {string}
 */
export function escapeTsvCell(value) {
  const s = value == null ? "" : String(value);
  if (/[\t\n\r"]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Serialize rows to TSV text (with header).
 * @param {string[][]} rows - data rows only (no header)
 * @param {string[]|null|undefined} [header] - optional output column names
 * @param {{ includePtd?: boolean }=} [options]
 * @returns {string}
 */
export function toTsv(rows, header, options = {}) {
  const outputHeader = resolveOutputHeader(header, options);
  const lines = [outputHeader.map(escapeTsvCell).join("\t")];
  for (const row of rows) {
    lines.push(row.map(escapeTsvCell).join("\t"));
  }
  // No trailing newline — matches reference cleaned TSV exports.
  return lines.join("\n");
}

/**
 * Whether the first non-empty input row should be treated as a column header.
 * - `true`  — always skip the first non-empty row
 * - `false` — never skip; every row is data
 * - omit / other — auto-detect known header names (PTD/ICD9CM…)
 * @param {unknown} value
 * @returns {boolean|null} true | false | null (auto)
 */
export function resolveHasInputHeader(value) {
  if (value === true) return true;
  if (value === false) return false;
  return null;
}

/**
 * Flatten MDC input TSV into cleaned cluster-expanded TSV.
 * @param {string} inputText
 * @param {{ outputHeader?: string[], includePtd?: boolean, hasInputHeader?: boolean }=} [options]
 * @returns {{
 *   tsv: string,
 *   rows: string[][],
 *   header: string[],
 *   stats: {
 *     inputLines: number,
 *     clusterHeaders: number,
 *     procedureRows: number,
 *     outputRows: number,
 *     emptyClusters: string[],
 *   },
 *   warnings: Array<{ level: 'error'|'warn'|'info', message: string, line?: number }>
 * }}
 */
export function parseMdcTsv(inputText, options = {}) {
  const includePtd = options.includePtd === true;
  const hasInputHeader = resolveHasInputHeader(options.hasInputHeader);
  const outputHeader = resolveOutputHeader(options.outputHeader, { includePtd });
  const text = normalizeText(inputText);
  const warnings = [];
  const rows = [];
  const stats = {
    inputLines: 0,
    clusterHeaders: 0,
    procedureRows: 0,
    outputRows: 0,
    emptyClusters: [],
  };

  if (!text.trim()) {
    warnings.push({
      level: "warn",
      message: "Input is empty. Paste or upload an MDC TSV file.",
    });
    return {
      tsv: toTsv([], outputHeader, { includePtd }),
      rows,
      header: outputHeader,
      stats,
      warnings,
    };
  }

  const lines = text.split("\n");
  let currentCluster = null;
  /** @type {string|null} */
  let lastClusterKey = null;
  /** @type {Set<string>} */
  const clustersWithCodes = new Set();
  /** @type {string[]} */
  const clusterOrder = [];
  let lineNo = 0;
  let sawData = false;
  let awaitingHeader = true;
  const minCols = includePtd ? 2 : 1;

  for (const rawLine of lines) {
    lineNo += 1;
    if (rawLine.trim() === "") continue;

    stats.inputLines += 1;
    const cells = splitTsvLine(rawLine);

    if (awaitingHeader) {
      awaitingHeader = false;
      const skipHeader =
        hasInputHeader === true ||
        (hasInputHeader === null && isInputHeader(cells, { includePtd }));
      if (skipHeader) {
        continue;
      }
    }
    sawData = true;

    if (cells.length < minCols) {
      warnings.push({
        level: "warn",
        message: `Line ${lineNo}: fewer than ${minCols} column${minCols === 1 ? "" : "s"}; skipped.`,
        line: lineNo,
      });
      continue;
    }

    const ptd = includePtd ? cells[0] || "" : "";
    const col1 = includePtd ? cells[1] || "" : cells[0] || "";
    const col2 = includePtd ? cells[2] || "" : cells[1] || "";

    if (includePtd ? !ptd && !col1 : !col1) {
      warnings.push({
        level: "warn",
        message: includePtd
          ? `Line ${lineNo}: blank PTD and ICD9CM; skipped.`
          : `Line ${lineNo}: blank ICD9CM; skipped.`,
        line: lineNo,
      });
      continue;
    }

    const cluster = parsePdcCluster(col1);
    if (cluster) {
      // Closing previous empty cluster tracking
      if (
        lastClusterKey &&
        !clustersWithCodes.has(lastClusterKey) &&
        !stats.emptyClusters.includes(lastClusterKey)
      ) {
        stats.emptyClusters.push(lastClusterKey);
        warnings.push({
          level: "warn",
          message: `Cluster ${lastClusterKey} has no ICD-9-CM procedure rows.`,
        });
      }

      currentCluster = cluster;
      lastClusterKey = `${cluster.code}`;
      if (!clusterOrder.includes(cluster.code)) clusterOrder.push(cluster.code);
      stats.clusterHeaders += 1;

      if (col2) {
        warnings.push({
          level: "info",
          message: `Line ${lineNo}: cluster header has a non-empty ICD9CM_DESC ("${col2}"); ignored.`,
          line: lineNo,
        });
      }
      continue;
    }

    // Procedure / leaf row
    stats.procedureRows += 1;

    if (!currentCluster) {
      warnings.push({
        level: "error",
        message: `Line ${lineNo}: ICD-9-CM code "${col1}" appears before any PDC/AX cluster header; skipped.`,
        line: lineNo,
      });
      continue;
    }

    if (!looksLikeIcd9CmCode(col1)) {
      warnings.push({
        level: "warn",
        message: `Line ${lineNo}: "${col1}" does not look like an ICD-9-CM code; included anyway under ${currentCluster.code}.`,
        line: lineNo,
      });
    }

    if (!col2) {
      warnings.push({
        level: "info",
        message: `Line ${lineNo}: empty ICD9CM_DESC for code ${col1}.`,
        line: lineNo,
      });
    }

    clustersWithCodes.add(currentCluster.code);
    if (includePtd) {
      rows.push([
        ptd,
        currentCluster.code,
        currentCluster.description,
        col1,
        col2,
      ]);
    } else {
      rows.push([
        currentCluster.code,
        currentCluster.description,
        col1,
        col2,
      ]);
    }
  }

  // Final empty-cluster check
  if (
    lastClusterKey &&
    !clustersWithCodes.has(lastClusterKey) &&
    !stats.emptyClusters.includes(lastClusterKey)
  ) {
    stats.emptyClusters.push(lastClusterKey);
    warnings.push({
      level: "warn",
      message: `Cluster ${lastClusterKey} has no ICD-9-CM procedure rows.`,
    });
  }

  stats.outputRows = rows.length;

  if (stats.clusterHeaders === 0 && stats.procedureRows > 0) {
    warnings.push({
      level: "error",
      message:
        'No PDC/AX cluster headers found. Expected rows like: "PDC P15KH …" or "AX 15PBX Catheterization".',
    });
  }

  if (stats.outputRows === 0 && sawData) {
    warnings.push({
      level: "warn",
      message: "No output rows produced. Check that procedure codes follow PDC/AX headers.",
    });
  }

  return {
    tsv: toTsv(rows, outputHeader, { includePtd }),
    rows,
    header: outputHeader,
    stats,
    warnings,
  };
}
