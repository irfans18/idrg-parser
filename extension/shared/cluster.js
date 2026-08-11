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
    toFlattenedTsv: toFlattenedTsv,
    toFlattenedTsvAll: toFlattenedTsvAll,
    isClusterHeaderText: isClusterHeaderText,
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
