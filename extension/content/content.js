/**
 * INA Grouper content script: inject copy controls on PDC/AX cluster headers.
 */
(function () {
  "use strict";

  var TAB_SELECTORS = ["#dvtab_1", "#dvtab_2", "#dvtab_3", "#dvtab_5"];
  var DEBOUNCE_MS = 150;
  var COPY_FLASH_MS = 1800;

  /**
   * @type {Record<string, { tabLabel: string }>}
   */
  var TAB_META = {
    dvtab_1: { tabLabel: "Procedures PDC" },
    dvtab_2: { tabLabel: "Diagnosis AX" },
    dvtab_3: { tabLabel: "Procedures AX" },
    dvtab_5: { tabLabel: "Diagnosis PDC" },
  };

  var debounceTimer = null;
  var observer = null;
  var enabled = true;

  var BUTTON_STYLE =
    "button{" +
    "all:unset;" +
    "box-sizing:border-box;" +
    "display:inline-flex;" +
    "align-items:center;" +
    "justify-content:center;" +
    "width:22px;" +
    "height:22px;" +
    "border-radius:4px;" +
    "cursor:pointer!important;" +
    "color:#1a3a4a;" +
    "background:#e8f0f4;" +
    "border:1px solid #9bb4c0;" +
    "}" +
    "button:hover{background:#d4e6ee;cursor:pointer!important;}" +
    "button:focus-visible{outline:2px solid #2a6f8a;outline-offset:1px;}" +
    "button.idrg-copied{background:#c8e6c9;border-color:#6a9e6e;}" +
    "button.idrg-copy-all{background:#eef4e8;border-color:#9bb48a;}" +
    "button.idrg-copy-all:hover{background:#e0ebd6;}" +
    "svg{width:14px;height:14px;display:block;pointer-events:none;}";

  var COPY_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path fill="currentColor" d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/>' +
    "</svg>";

  /* Two stacked pages — copy-all only (active tab title) */
  var COPY_ALL_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path fill="currentColor" d="M4 6H2v14c0 1.1.9 2 2 2h14v-2H4V6zm16-4H8c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h12c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zm0 14H8V4h12v12z"/>' +
    "</svg>";

  var CHECK_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
    '<path fill="currentColor" d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17z"/>' +
    "</svg>";

  function normalizeText(value) {
    return String(value || "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function headerTextFromCell(td) {
    return (td.textContent || "").trim();
  }

  function headerCellFromRow(tr) {
    if (!tr || tr.nodeType !== 1) return null;
    return tr.querySelector('td[colspan="2"]');
  }

  function isHeaderRow(tr) {
    var td = headerCellFromRow(tr);
    if (!td) return false;
    return IdrgCluster.isClusterHeaderText(headerTextFromCell(td));
  }

  function isTransparentColor(value) {
    if (!value || value === "transparent") return true;
    var m = String(value)
      .trim()
      .match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
    if (!m) return false;
    if (m[4] == null) return false;
    return parseFloat(m[4]) === 0;
  }

  /**
   * Read font/background color from a source cell (incl. legacy <font color>).
   * @param {Element|null} td
   * @returns {{ color?: string, backgroundColor?: string }|null}
   */
  function readCellColorStyle(td) {
    if (!td) return null;
    var font = td.querySelector("font[color]");
    var el = font || td;
    var out = {};

    if (font) {
      var attr = (font.getAttribute("color") || "").trim();
      if (attr) out.color = attr;
    }

    var cs = window.getComputedStyle(el);
    if (!out.color && cs.color && !isTransparentColor(cs.color)) {
      out.color = cs.color;
    }
    if (cs.backgroundColor && !isTransparentColor(cs.backgroundColor)) {
      out.backgroundColor = cs.backgroundColor;
    } else if (el !== td) {
      var tdCs = window.getComputedStyle(td);
      if (tdCs.backgroundColor && !isTransparentColor(tdCs.backgroundColor)) {
        out.backgroundColor = tdCs.backgroundColor;
      }
    }

    return Object.keys(out).length ? out : null;
  }

  function collectLeaves(headerTr) {
    var leaves = [];
    var row = headerTr.nextElementSibling;
    while (row) {
      if (isHeaderRow(row)) break;
      var cells = row.querySelectorAll("td");
      if (cells.length >= 2) {
        var code = (cells[0].textContent || "").trim();
        var description = (cells[1].textContent || "").trim();
        if (code) {
          leaves.push({
            code: code,
            description: description,
            codeStyle: readCellColorStyle(cells[0]),
            descriptionStyle: readCellColorStyle(cells[1]),
          });
        }
      }
      row = row.nextElementSibling;
    }
    return leaves;
  }

  function collectHeaderCells(panel) {
    var headers = [];
    var cells = panel.querySelectorAll('table.invisible td[colspan="2"]');
    for (var i = 0; i < cells.length; i++) {
      var td = cells[i];
      if (IdrgCluster.isClusterHeaderText(headerTextFromCell(td))) {
        headers.push(td);
      }
    }
    return headers;
  }

  function collectAllClusters(panel) {
    var items = [];
    var headers = collectHeaderCells(panel);
    for (var i = 0; i < headers.length; i++) {
      var td = headers[i];
      var cluster = IdrgCluster.parsePdcCluster(headerTextFromCell(td));
      if (!cluster) continue;
      var tr = td.closest("tr");
      if (!tr) continue;
      items.push({
        cluster: cluster,
        clusterStyle: readCellColorStyle(td),
        leaves: collectLeaves(tr),
      });
    }
    return items;
  }

  function isPanelVisible(panel) {
    if (!panel) return false;
    var style = window.getComputedStyle(panel);
    if (style.display === "none" || style.visibility === "hidden") return false;
    if (style.opacity === "0") return false;
    return panel.getClientRects().length > 0;
  }

  function findTabTitleTextNode(labelText) {
    var needle = normalizeText(labelText);
    if (!needle) return null;

    var walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
      null
    );
    var node;
    while ((node = walker.nextNode())) {
      if (normalizeText(node.nodeValue) !== needle) continue;
      var parent = node.parentElement;
      if (!parent) continue;
      if (parent.closest && parent.closest("[id^='dvtab_']")) continue;
      if (parent.closest && parent.closest(".idrg-tab-action")) continue;
      return node;
    }
    return null;
  }

  function findTabTitleByPanelId(panelId) {
    var n = String(panelId || "").replace(/^dvtab_/, "");
    if (!n) return null;

    var els = document.querySelectorAll(
      "[onclick], [href], [data-tab], [data-target]"
    );
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.closest && el.closest("[id^='dvtab_']")) continue;
      var s =
        (el.getAttribute("onclick") || "") +
        " " +
        (el.getAttribute("href") || "") +
        " " +
        (el.getAttribute("data-tab") || "") +
        " " +
        (el.getAttribute("data-target") || "");
      if (s.indexOf(panelId) !== -1) return el;
      if (
        new RegExp(
          "(?:dvtab[_-]?" +
            n +
            "|tab\\s*[=:(]\\s*['\"]?" +
            n +
            "|show\\w*tab\\w*\\s*\\(\\s*['\"]?" +
            n +
            ")",
          "i"
        ).test(s)
      ) {
        return el;
      }
    }
    return null;
  }

  function markTabHostInline(fromEl) {
    if (!fromEl || !fromEl.classList) return;
    fromEl.classList.add("idrg-tab-host");

    var el = fromEl;
    while (el && el !== document.body) {
      var tag = el.tagName;
      if (tag === "TD" || tag === "TH" || tag === "A" || tag === "LI") {
        el.classList.add("idrg-tab-host");
        break;
      }
      el = el.parentElement;
    }
  }

  function clearTabHostMarks() {
    var hosts = document.querySelectorAll(".idrg-tab-host");
    for (var i = 0; i < hosts.length; i++) {
      if (!hosts[i].querySelector(".idrg-tab-action")) {
        hosts[i].classList.remove("idrg-tab-host");
      }
    }
  }

  function panelHasCopyableData(panel) {
    var items = collectAllClusters(panel);
    for (var i = 0; i < items.length; i++) {
      if (items[i].leaves && items[i].leaves.length > 0) return true;
    }
    return false;
  }

  function findExistingTabAction(root, panelId) {
    if (!root) return null;
    var actions = root.querySelectorAll
      ? root.querySelectorAll(".idrg-tab-action")
      : [];
    // Also check next sibling of root if root is a text node's parent
    if (root.parentElement) {
      var siblings = root.parentElement.querySelectorAll(".idrg-tab-action");
      for (var s = 0; s < siblings.length; s++) {
        if (siblings[s].getAttribute("data-idrg-tab-panel") === panelId) {
          return siblings[s];
        }
      }
    }
    for (var i = 0; i < actions.length; i++) {
      if (actions[i].getAttribute("data-idrg-tab-panel") === panelId) {
        return actions[i];
      }
    }
    return null;
  }

  function createTabAction(panelId) {
    var action = document.createElement("span");
    action.className = "idrg-tab-action";
    action.setAttribute("data-idrg-tab-panel", panelId);
    action.setAttribute("data-idrg-tab-action", "1");
    return action;
  }

  function insertTabActionAfterText(textNode, action) {
    var parent = textNode.parentNode;
    if (!parent) return false;
    if (textNode.nextSibling) {
      parent.insertBefore(action, textNode.nextSibling);
    } else {
      parent.appendChild(action);
    }
    markTabHostInline(parent);
    return true;
  }

  function copyViaExecCommand(tsv, html) {
    return new Promise(function (resolve, reject) {
      function onCopy(event) {
        try {
          event.clipboardData.setData("text/plain", tsv);
          if (html) event.clipboardData.setData("text/html", html);
          event.preventDefault();
        } catch (err) {
          /* ignore — execCommand result still decides success */
        }
      }

      document.addEventListener("copy", onCopy, true);
      try {
        var ok = document.execCommand("copy");
        document.removeEventListener("copy", onCopy, true);
        if (ok) resolve();
        else reject(new Error("execCommand copy failed"));
      } catch (err) {
        document.removeEventListener("copy", onCopy, true);
        reject(err);
      }
    });
  }

  /**
   * Dual clipboard: plain TSV + HTML table (colors for Sheets/Excel).
   * @param {string} tsv
   * @param {string} html
   * @returns {Promise<void>}
   */
  function copyTsvAndHtml(tsv, html) {
    if (
      navigator.clipboard &&
      window.ClipboardItem &&
      window.isSecureContext
    ) {
      try {
        var payload = { "text/plain": new Blob([tsv], { type: "text/plain" }) };
        if (html) {
          payload["text/html"] = new Blob([html], { type: "text/html" });
        }
        return navigator.clipboard.write([new ClipboardItem(payload)]).catch(
          function () {
            return copyViaExecCommand(tsv, html);
          }
        );
      } catch (err) {
        return copyViaExecCommand(tsv, html);
      }
    }
    return copyViaExecCommand(tsv, html);
  }

  function setButtonTitle(btn, title) {
    var host = btn.getRootNode() && btn.getRootNode().host;
    btn.setAttribute("title", title);
    btn.setAttribute("aria-label", title);
    btn.setAttribute("data-idrg-title", title);
    if (host) host.setAttribute("title", title);
  }

  function flashButton(btn, message) {
    var host = btn.getRootNode() && btn.getRootNode().host;
    var prevTitle =
      btn.getAttribute("data-idrg-title") || btn.getAttribute("title") || "";
    var prevHtml = btn.innerHTML;
    btn.setAttribute("title", message);
    btn.setAttribute("aria-label", message);
    if (host) host.setAttribute("title", message);
    btn.classList.add("idrg-copied");
    btn.innerHTML = CHECK_ICON;
    setTimeout(function () {
      btn.setAttribute("title", prevTitle);
      btn.setAttribute("aria-label", prevTitle);
      if (host) host.setAttribute("title", prevTitle);
      btn.classList.remove("idrg-copied");
      btn.innerHTML = prevHtml;
    }, COPY_FLASH_MS);
  }

  function createShadowButton(options) {
    var host = document.createElement("span");
    host.setAttribute(options.attr, "1");
    host.setAttribute("title", options.title);
    host.style.cursor = "pointer";

    var shadow = host.attachShadow({ mode: "open" });
    var classAttr = options.buttonClass
      ? ' class="' + options.buttonClass + '"'
      : "";
    shadow.innerHTML =
      "<style>" +
      BUTTON_STYLE +
      "</style>" +
      '<button type="button"' +
      classAttr +
      ' title="' +
      options.title +
      '" aria-label="' +
      options.title +
      '" data-idrg-title="' +
      options.title +
      '">' +
      options.icon +
      "</button>";

    var btn = shadow.querySelector("button");
    btn.addEventListener("click", function (event) {
      event.preventDefault();
      event.stopPropagation();
      options.onClick(btn);
    });

    return host;
  }

  function createCopyHost(headerTd, clusterCode) {
    var title = "Copy " + clusterCode;
    return createShadowButton({
      attr: "data-idrg-copy",
      title: title,
      icon: COPY_ICON,
      onClick: function (btn) {
        var cluster = IdrgCluster.parsePdcCluster(headerTextFromCell(headerTd));
        if (!cluster) return;

        var headerTr = headerTd.closest("tr");
        if (!headerTr) return;

        var leaves = collectLeaves(headerTr);
        var clusterStyle = readCellColorStyle(headerTd);
        var tsv = IdrgCluster.toFlattenedTsv(cluster, leaves);
        var html = IdrgCluster.toFlattenedHtml(cluster, leaves, clusterStyle);

        copyTsvAndHtml(tsv, html)
          .then(function () {
            flashButton(btn, "Copied!");
          })
          .catch(function () {
            flashButton(btn, "Copy failed");
          });
      },
    });
  }

  function syncCopyHostTitle(host, clusterCode) {
    var want = "Copy " + clusterCode;
    var btn = host.shadowRoot && host.shadowRoot.querySelector("button");
    if (!btn) {
      host.setAttribute("title", want);
      return;
    }
    var prev = btn.getAttribute("data-idrg-title") || "";
    if (prev === want) return;
    if (btn.classList.contains("idrg-copied")) return;
    setButtonTitle(btn, want);
  }

  function createCopyAllHost(panel, title) {
    return createShadowButton({
      attr: "data-idrg-copy-all",
      title: title,
      buttonClass: "idrg-copy-all",
      icon: COPY_ALL_ICON,
      onClick: function (btn) {
        var items = collectAllClusters(panel);
        var rowCount = 0;
        for (var i = 0; i < items.length; i++) {
          rowCount += items[i].leaves.length;
        }
        var tsv = IdrgCluster.toFlattenedTsvAll(items);
        var html = IdrgCluster.toFlattenedHtmlAll(items);

        copyTsvAndHtml(tsv, html)
          .then(function () {
            flashButton(
              btn,
              "Copied " + rowCount + " rows (" + items.length + " sections)"
            );
          })
          .catch(function () {
            flashButton(btn, "Copy failed");
          });
      },
    });
  }

  function unwrapHeaderLabel(td) {
    var oldLabel = td.querySelector(".idrg-header-label");
    if (!oldLabel) return;
    while (oldLabel.firstChild) {
      td.insertBefore(oldLabel.firstChild, oldLabel);
    }
    oldLabel.remove();
  }

  function removeLegacyCopyCells(headerTr) {
    var cells = headerTr.querySelectorAll("td.idrg-copy-cell");
    for (var i = 0; i < cells.length; i++) {
      cells[i].remove();
    }
  }

  function findHeaderTitleTextNode(td) {
    var child = td.firstChild;
    while (child) {
      if (child.nodeType === 3 && String(child.nodeValue || "").trim()) {
        return child;
      }
      child = child.nextSibling;
    }
    return null;
  }

  function placeCopyHostAfterTitle(headerTd, host) {
    var titleNode = findHeaderTitleTextNode(headerTd);
    if (!titleNode) {
      if (host.parentNode !== headerTd || headerTd.lastChild !== host) {
        headerTd.appendChild(host);
      }
      return;
    }
    // Already immediately after the title — do not re-insert (avoids
    // MutationObserver churn and cursor flicker on hover).
    if (titleNode.nextSibling === host) return;
    if (titleNode.nextSibling) {
      headerTd.insertBefore(host, titleNode.nextSibling);
    } else {
      headerTd.appendChild(host);
    }
  }

  function injectCopyControl(headerTd) {
    var headerTr = headerTd.closest("tr");
    if (!headerTr) return;

    removeLegacyCopyCells(headerTr);
    unwrapHeaderLabel(headerTd);

    var staleAll = headerTd.querySelector('[data-idrg-copy-all="1"]');
    if (staleAll) staleAll.remove();

    var cluster = IdrgCluster.parsePdcCluster(headerTextFromCell(headerTd));
    if (!cluster) return;

    headerTd.classList.add("idrg-header-cell");

    var existing = headerTd.querySelector('[data-idrg-copy="1"]');
    if (existing) {
      placeCopyHostAfterTitle(headerTd, existing);
      syncCopyHostTitle(existing, cluster.code);
      return;
    }

    placeCopyHostAfterTitle(headerTd, createCopyHost(headerTd, cluster.code));
  }

  function removeLegacyPanelToolbars() {
    var toolbars = document.querySelectorAll(
      ".idrg-panel-toolbar, [data-idrg-toolbar]"
    );
    for (var i = 0; i < toolbars.length; i++) {
      toolbars[i].remove();
    }
  }

  function removeStaleTabActions(activePanelId) {
    var actions = document.querySelectorAll(".idrg-tab-action");
    for (var i = 0; i < actions.length; i++) {
      var action = actions[i];
      var panelId = action.getAttribute("data-idrg-tab-panel");
      if (!activePanelId || panelId !== activePanelId) {
        action.remove();
      }
    }
    clearTabHostMarks();
  }

  function ensureTabActionButton(action, panel, title) {
    var existingAll = action.querySelector('[data-idrg-copy-all="1"]');
    if (existingAll) {
      var btn =
        existingAll.shadowRoot &&
        existingAll.shadowRoot.querySelector("button");
      var prev = btn && (btn.getAttribute("data-idrg-title") || "");
      if (prev !== title) {
        existingAll.remove();
        existingAll = null;
      }
    }
    if (!existingAll) {
      action.textContent = "";
      action.appendChild(createCopyAllHost(panel, title));
    }
  }

  function injectActiveTabCopyAll() {
    removeLegacyPanelToolbars();

    var activePanel = null;
    var activeMeta = null;

    for (var i = 0; i < TAB_SELECTORS.length; i++) {
      var panel = document.querySelector(TAB_SELECTORS[i]);
      if (!panel || !isPanelVisible(panel)) continue;
      activePanel = panel;
      activeMeta = TAB_META[panel.id];
      break;
    }

    if (
      !activePanel ||
      !activeMeta ||
      !panelHasCopyableData(activePanel)
    ) {
      removeStaleTabActions(null);
      return;
    }

    removeStaleTabActions(activePanel.id);

    var textNode = findTabTitleTextNode(activeMeta.tabLabel);
    var action = null;

    if (textNode && textNode.parentNode) {
      // Prefer an action already sitting next to this title text.
      var sib = textNode.nextSibling;
      while (sib && sib.nodeType === 3 && !String(sib.nodeValue || "").trim()) {
        sib = sib.nextSibling;
      }
      if (
        sib &&
        sib.nodeType === 1 &&
        sib.classList &&
        sib.classList.contains("idrg-tab-action") &&
        sib.getAttribute("data-idrg-tab-panel") === activePanel.id
      ) {
        action = sib;
      } else {
        action = findExistingTabAction(textNode.parentElement, activePanel.id);
      }

      if (!action) {
        action = createTabAction(activePanel.id);
        insertTabActionAfterText(textNode, action);
      } else {
        markTabHostInline(textNode.parentElement);
      }
    } else {
      // Fallback: attribute-based tab control element.
      var tabEl = findTabTitleByPanelId(activePanel.id);
      if (!tabEl) return;

      action = findExistingTabAction(tabEl, activePanel.id);
      if (!action) {
        action = createTabAction(activePanel.id);
        tabEl.appendChild(action);
      }
      markTabHostInline(tabEl);
    }

    ensureTabActionButton(action, activePanel, "Copy " + activeMeta.tabLabel);
  }

  function scanAndInject() {
    if (!enabled || typeof IdrgCluster === "undefined") return;

    injectActiveTabCopyAll();

    for (var i = 0; i < TAB_SELECTORS.length; i++) {
      var panel = document.querySelector(TAB_SELECTORS[i]);
      if (!panel) continue;

      var headers = collectHeaderCells(panel);
      for (var j = 0; j < headers.length; j++) {
        injectCopyControl(headers[j]);
      }
    }
  }

  function removeInjectedUi() {
    removeLegacyPanelToolbars();
    removeStaleTabActions(null);

    var copyHosts = document.querySelectorAll(
      '[data-idrg-copy="1"], [data-idrg-copy-all="1"]'
    );
    for (var i = 0; i < copyHosts.length; i++) {
      copyHosts[i].remove();
    }

    var headerCells = document.querySelectorAll("td.idrg-header-cell");
    for (var j = 0; j < headerCells.length; j++) {
      unwrapHeaderLabel(headerCells[j]);
      headerCells[j].classList.remove("idrg-header-cell");
      removeLegacyCopyCells(headerCells[j].closest("tr"));
    }
  }

  function scheduleScan() {
    if (!enabled) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(function () {
      debounceTimer = null;
      scanAndInject();
    }, DEBOUNCE_MS);
  }

  function findObserveRoot() {
    for (var i = 0; i < TAB_SELECTORS.length; i++) {
      var panel = document.querySelector(TAB_SELECTORS[i]);
      if (panel && panel.parentElement) {
        // Include tab strip siblings when possible
        return panel.parentElement.parentElement || panel.parentElement;
      }
    }
    return document.body;
  }

  function stopObserver() {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (observer) {
      observer.disconnect();
      observer = null;
    }
  }

  function startObserver() {
    if (observer || !enabled) return;
    var root = findObserveRoot();
    if (!root) return;

    observer = new MutationObserver(function () {
      scheduleScan();
    });
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "class", "hidden"],
    });
  }

  function setEnabled(next) {
    var on = next !== false;
    if (on === enabled) {
      if (on) {
        scanAndInject();
        startObserver();
      }
      return;
    }
    enabled = on;
    if (enabled) {
      scanAndInject();
      startObserver();
    } else {
      stopObserver();
      removeInjectedUi();
    }
  }

  function init() {
    chrome.storage.local.get({ enabled: true }, function (result) {
      setEnabled(result.enabled !== false);
    });

    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area !== "local" || !changes.enabled) return;
      setEnabled(changes.enabled.newValue !== false);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
