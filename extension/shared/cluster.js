/**
 * Shared PDC/AX helpers for the Chrome extension (classic script, no ES modules).
 * Mirrors parsePdcCluster / escapeTsvCell from public/js/parser.js.
 */
(function (global) {
  "use strict";

  var CLUSTER_HEADER_PATTERN = /^(?:PDC|AX)\s+(\S+)(?:\s+(.+))?$/i;

  var OUTPUT_HEADER = [
    "Cluster_Code",
    "Cluster_Description",
    "ICD9CM_Code",
    "ICD9CM_Description",
  ];

  /**
   * @param {string} icd9cmCell
   * @returns {{ code: string, description: string } | null}
   */
  function parsePdcCluster(icd9cmCell) {
    var match = String(icd9cmCell || "")
      .trim()
      .match(CLUSTER_HEADER_PATTERN);
    if (!match) return null;
    return {
      code: match[1].trim(),
      description: (match[2] || "").trim(),
    };
  }

  /**
   * @param {string|number|null|undefined} value
   * @returns {string}
   */
  function escapeTsvCell(value) {
    var s = value == null ? "" : String(value);
    if (/[\t\n\r"]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  /**
   * Flatten one or more clusters to TSV (header included, no trailing newline).
   * @param {Array<{ cluster: { code: string, description: string }, leaves: Array<{ code: string, description: string }> }>} items
   * @returns {string}
   */
  function toFlattenedTsvAll(items) {
    var lines = [OUTPUT_HEADER.map(escapeTsvCell).join("\t")];
    var list = items || [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i] || {};
      var cluster = item.cluster || {};
      var leaves = item.leaves || [];
      var code = cluster.code != null ? String(cluster.code) : "";
      var desc = cluster.description != null ? String(cluster.description) : "";
      for (var j = 0; j < leaves.length; j++) {
        var leaf = leaves[j];
        lines.push(
          [
            escapeTsvCell(code),
            escapeTsvCell(desc),
            escapeTsvCell(leaf.code),
            escapeTsvCell(leaf.description),
          ].join("\t")
        );
      }
    }
    return lines.join("\n");
  }

  /**
   * Flatten one cluster + leaf rows to TSV (header included, no trailing newline).
   * @param {{ code: string, description: string }} cluster
   * @param {Array<{ code: string, description: string }>} leaves
   * @returns {string}
   */
  function toFlattenedTsv(cluster, leaves) {
    return toFlattenedTsvAll([{ cluster: cluster, leaves: leaves || [] }]);
  }

  /**
   * @param {string|number|null|undefined} value
   * @returns {string}
   */
  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /**
   * @param {{ color?: string, backgroundColor?: string }|null|undefined} style
   * @returns {string}
   */
  function styleAttr(style) {
    if (!style) return "";
    var parts = [];
    if (style.color) parts.push("color:" + style.color);
    if (style.backgroundColor) {
      parts.push("background-color:" + style.backgroundColor);
    }
    if (!parts.length) return "";
    return ' style="' + escapeHtml(parts.join(";")) + '"';
  }

  /**
   * @param {string} value
   * @param {{ color?: string, backgroundColor?: string }|null|undefined} style
   * @returns {string}
   */
  function htmlTd(value, style) {
    return "<td" + styleAttr(style) + ">" + escapeHtml(value) + "</td>";
  }

  /**
   * HTML table for Sheets/Excel paste (inline colors from source DOM).
   * @param {Array<{
   *   cluster: { code: string, description: string },
   *   clusterStyle?: { color?: string, backgroundColor?: string }|null,
   *   leaves: Array<{
   *     code: string,
   *     description: string,
   *     codeStyle?: { color?: string, backgroundColor?: string }|null,
   *     descriptionStyle?: { color?: string, backgroundColor?: string }|null
   *   }>
   * }>} items
   * @returns {string}
   */
  function toFlattenedHtmlAll(items) {
    var rows = ["<tr>"];
    for (var h = 0; h < OUTPUT_HEADER.length; h++) {
      rows.push(htmlTd(OUTPUT_HEADER[h], null));
    }
    rows.push("</tr>");

    var list = items || [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i] || {};
      var cluster = item.cluster || {};
      var clusterStyle = item.clusterStyle || null;
      var leaves = item.leaves || [];
      var code = cluster.code != null ? String(cluster.code) : "";
      var desc = cluster.description != null ? String(cluster.description) : "";
      for (var j = 0; j < leaves.length; j++) {
        var leaf = leaves[j];
        rows.push(
          "<tr>" +
            htmlTd(code, clusterStyle) +
            htmlTd(desc, clusterStyle) +
            htmlTd(leaf.code, leaf.codeStyle) +
            htmlTd(leaf.description, leaf.descriptionStyle) +
            "</tr>"
        );
      }
    }

    return (
      '<html><body><table border="1" cellspacing="0" cellpadding="2">' +
      rows.join("") +
      "</table></body></html>"
    );
  }

  /**
   * @param {{ code: string, description: string }} cluster
   * @param {Array<object>} leaves
   * @param {{ color?: string, backgroundColor?: string }|null|undefined} clusterStyle
   * @returns {string}
   */
  function toFlattenedHtml(cluster, leaves, clusterStyle) {
    return toFlattenedHtmlAll([
      {
        cluster: cluster,
        clusterStyle: clusterStyle || null,
        leaves: leaves || [],
      },
    ]);
  }

  /**
   * @param {string} text
   * @returns {boolean}
   */
  function isClusterHeaderText(text) {
    return parsePdcCluster(text) != null;
  }

  global.IdrgCluster = {
    CLUSTER_HEADER_PATTERN: CLUSTER_HEADER_PATTERN,
    OUTPUT_HEADER: OUTPUT_HEADER,
    parsePdcCluster: parsePdcCluster,
    escapeTsvCell: escapeTsvCell,
    escapeHtml: escapeHtml,
    toFlattenedTsv: toFlattenedTsv,
    toFlattenedTsvAll: toFlattenedTsvAll,
    toFlattenedHtml: toFlattenedHtml,
    toFlattenedHtmlAll: toFlattenedHtmlAll,
    isClusterHeaderText: isClusterHeaderText,
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
