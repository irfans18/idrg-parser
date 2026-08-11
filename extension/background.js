/**
 * Toolbar click toggles the content-script UI on matching INA Grouper tabs.
 * State is persisted in chrome.storage.local (enabled defaults to true).
 */
(function () {
  "use strict";

  var STORAGE_KEY = "enabled";

  function applyActionUi(enabled) {
    var on = enabled !== false;
    chrome.action.setBadgeText({ text: on ? "" : "OFF" });
    chrome.action.setBadgeBackgroundColor({ color: on ? "#2a6f8a" : "#6b7280" });
    chrome.action.setTitle({
      title: on
        ? "iDRG Copier: On (click to turn off)"
        : "iDRG Copier: Off (click to turn on)",
    });
  }

  function readEnabled(callback) {
    chrome.storage.local.get({ enabled: true }, function (result) {
      callback(result.enabled !== false);
    });
  }

  function setEnabled(enabled) {
    chrome.storage.local.set({ enabled: enabled }, function () {
      applyActionUi(enabled);
    });
  }

  chrome.runtime.onInstalled.addListener(function () {
    readEnabled(applyActionUi);
  });

  chrome.runtime.onStartup.addListener(function () {
    readEnabled(applyActionUi);
  });

  // Sync badge if storage is changed elsewhere.
  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area !== "local" || !changes[STORAGE_KEY]) return;
    applyActionUi(changes[STORAGE_KEY].newValue !== false);
  });

  chrome.action.onClicked.addListener(function () {
    readEnabled(function (enabled) {
      setEnabled(!enabled);
    });
  });

  // Initial badge for service-worker wakeups.
  readEnabled(applyActionUi);
})();
