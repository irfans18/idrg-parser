#!/bin/bash
# Opens Chrome/Edge Extensions + Finder on the extension folder.
# Note: `open -a … chrome://…` is ignored by macOS; use AppleScript instead.
set -euo pipefail

cd "$(dirname "$0")"
EXT_DIR="$(pwd)/extension"

if [[ ! -f "$EXT_DIR/manifest.json" ]]; then
  osascript -e 'display alert "iDRG Copier" message "Could not find the extension folder.\n\nUnzip the full package first, then run this installer again." as critical' >/dev/null
  exit 1
fi

BROWSER=""
EXT_URL=""
if [[ -d "/Applications/Google Chrome.app" ]] || [[ -d "$HOME/Applications/Google Chrome.app" ]]; then
  BROWSER="Google Chrome"
  EXT_URL="chrome://extensions/"
elif [[ -d "/Applications/Microsoft Edge.app" ]] || [[ -d "$HOME/Applications/Microsoft Edge.app" ]]; then
  BROWSER="Microsoft Edge"
  EXT_URL="edge://extensions/"
elif [[ -d "/Applications/Chromium.app" ]] || [[ -d "$HOME/Applications/Chromium.app" ]]; then
  BROWSER="Chromium"
  EXT_URL="chrome://extensions/"
fi

open "$EXT_DIR"

if [[ -z "$BROWSER" ]]; then
  osascript -e 'display alert "iDRG Copier" message "Google Chrome (or Edge) was not found.\n\nOpen chrome://extensions yourself, then Load unpacked → select the extension folder that opened in Finder." as critical' >/dev/null
else
  # macOS `open -a "Google Chrome" "chrome://…"` does not open chrome:// pages.
  # AppleScript `open location` does.
  if ! osascript -e "tell application \"$BROWSER\" to activate" \
                 -e "tell application \"$BROWSER\" to open location \"$EXT_URL\"" >/dev/null 2>&1; then
    # Fallback: new tab via Chrome/Edge dictionary
    osascript >/dev/null 2>&1 <<EOF || true
tell application "$BROWSER"
  activate
  if (count windows) = 0 then make new window
  set URL of active tab of window 1 to "$EXT_URL"
end tell
EOF
  fi
  printf '%s' "$EXT_URL" | pbcopy
fi

osascript <<'APPLESCRIPT' >/dev/null
display dialog "Install iDRG PDC/AX Copier

1. In Chrome, turn ON Developer mode (top-right toggle).
2. Click \"Load unpacked\".
3. Select the \"extension\" folder that just opened in Finder
   (it must contain manifest.json).
4. Done — open INA Grouper to use the copy controls.

If Extensions did not open, paste from the clipboard into the address bar (chrome://extensions).

Keep this unzipped folder on disk. Chrome loads the extension from that path." buttons {"OK"} default button 1 with title "iDRG Copier — install"
APPLESCRIPT
