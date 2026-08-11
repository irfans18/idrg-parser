# AGENTS.md — iDRG Parser project context

Guidance for AI agents working in this repository. Read this before changing code or planning features.

## What this project is

**iDRG MDC Parser** — tooling around Indonesian Diagnosis Related Groups (iDRG) cluster data:

1. **Web app (shipped)** — Client-side TSV flattener: paste/upload raw MDC/PDC/AX exports → cleaned cluster-expanded TSV. Static site under `public/`, deployed via Netlify.
2. **Chrome extension (shipped)** — Content script for [INA Grouper](https://inacbg.kemkes.go.id/inagrouper) that injects a per-section copy control on each PDC/AX header and a “copy all” control beside the active tab title.

Nothing is uploaded to a backend today. Prefer keeping parse logic client-side and credential-free.

## Domain terms

| Term | Meaning |
| --- | --- |
| **MDC** | Major Diagnostic Category (e.g. 32 Burns) |
| **PDC** | Procedure / Diagnosis Cluster header, e.g. `PDC P32AA Skin Graft Procedures` |
| **AX** | Auxiliary cluster header, e.g. `AX 32BX Inhalation Injuries` |
| **PTD** | Patient Type Designation (optional input column; e.g. inpatient/outpatient) |
| **ICD-9-CM** | Procedure codes under PDC (e.g. `85.82`) |
| **ICD-10** | Diagnosis codes under Diagnosis AX (e.g. `J96.0`, `T27.0`) |
| **INA Grouper** | Official Kemenkes app at `https://inacbg.kemkes.go.id/inagrouper` (login required for PDC/AX UI) |

Cluster header pattern (shared across parser + extension):

```text
^(?:PDC|AX)\s+(\S+)(?:\s+(.+))?$
```

Implemented as `parsePdcCluster` / `CLUSTER_HEADER_PATTERN` in `public/js/parser.js`, and mirrored in `extension/shared/cluster.js` for the content script (classic IIFE, no ES modules).

## Repository layout

```text
public/
  index.html          # Web UI shell
  css/styles.css
  js/app.js           # UI wiring (parse, copy, download, sample)
  js/parser.js        # Core TSV flatten (ES module) — source of truth for parse rules
  samples/            # Sample input/output TSV
  downloads/
    idrg-pdc-ax-copier.zip  # Shareable Load-unpacked installer (from pack script)
extension/            # Chrome MV3 package for INA Grouper
  manifest.json
  background.js       # Action click → toggle enabled in chrome.storage
  content/
    content.js        # Scan headers, inject copy UI, MutationObserver, clipboard
    content.css       # Host flex rules for header cells
  shared/
    cluster.js        # Copied parsePdcCluster + flattened TSV helpers
  icons/
packaging/
  extension-installer/  # How to install.txt + Mac/Windows install helpers
scripts/
  update-extension-installer.sh  # Repack zip; optional --bump patch|minor|major or --version
  pack-extension.sh              # Alias for repack-only
mdc21.tsv             # Repo sample (mirrors public sample)
mdc21_cleaned.tsv     # Expected cleaned output
netlify.toml          # publish = public/
AGENTS.md             # This file
.cursor/              # Cursor skills, rules, agents
```

## Web app conventions

- **No build step** for `public/` — plain ES modules, serve with `npx serve public` or `python3 -m http.server`.
- Core API: `parseMdcTsv(text, options?)` → `{ tsv, rows, header, stats, warnings }`.
- Options: `outputHeader`, `includePtd`, `hasInputHeader` (`true` | `false` | omit = auto-detect).
- Output has **no trailing newline** (matches reference cleaned TSVs).
- Prefer extending `parser.js` over duplicating cluster/header logic in the UI.
- Keep UI changes consistent with existing `public/` design (Fraunces / IBM Plex, existing CSS variables).

### Input / output shapes

**Input (with PTD):** `PTD | ICD9CM | ICD9CM_DESC`  
**Input (no PTD):** `ICD9CM | ICD9CM_DESC`

Cluster header rows put `PDC …` or `AX …` in the ICD9CM cell; following leaf rows inherit that cluster until the next header.

**Output (with PTD):** `PTD | Cluster_Code | Cluster_Description | ICD9CM_Code | ICD9CM_Description`  
**Output (no PTD):** `Cluster_Code | Cluster_Description | ICD9CM_Code | ICD9CM_Description`

## Chrome extension — design decisions

### Target

- Login: [https://inacbg.kemkes.go.id/inagrouper](https://inacbg.kemkes.go.id/inagrouper)
- Post-login (casemix workshop UI): [https://inacbg.kemkes.go.id/inagrouper/index.php?XP_casemixworkshop](https://inacbg.kemkes.go.id/inagrouper/index.php?XP_casemixworkshop)
- Post-login UI: MDC list, Inpatient/Outpatient, tabs including **Diagnosis PDC**, **Procedures PDC**, **Diagnosis AX**, **Procedures AX**
- Headers in the content panel: `PDC P32AA Skin Graft Procedures`, `AX 32BX Inhalation Injuries`, etc.
- Leaf lines: code + description (ICD-9 procedures or ICD-10 diagnoses)

### Confirmed DOM

Cluster lists live in the top document (not an iframe) inside tab panels:

| Tab | Panel id |
| --- | --- |
| Procedures PDC | `#dvtab_1` |
| Diagnosis AX | `#dvtab_2` |
| Procedures AX | `#dvtab_3` |
| Diagnosis PDC | `#dvtab_5` |

Structure (shared across those four tabs):

```html
<table class="invisible">
  <tr><td colspan="2" style="font-weight:bold;…">PDC P32KC …</td></tr>
  <tr><td>86.01</td><td>Aspiration of skin…</td></tr>
  <!-- next header rowspan starts next cluster -->
</table>
```

- Header: `td[colspan="2"]` whose text matches the PDC/AX regex.
- Leaves: following sibling `<tr>`s with two cells until the next header.
- Skip `#dvtab_0` (Logic Sequence) and `#dvtab_4` (DC & DRG).
- `all_frames: false`.

### Architecture

- **Manifest V3** content script; inject after user is already logged in (session cookies stay in the browser — never store passwords).
- Toolbar **action click toggles On/Off** (no popup). State lives in `chrome.storage.local` (`enabled`, default `true`); `background.js` updates the action badge/title (`OFF` when disabled). Content script listens for storage changes, tears down injected copy UI when off, and re-injects when on.
- Confirmed `matches`:

  ```json
  "matches": [
    "https://inacbg.kemkes.go.id/inagrouper",
    "https://inacbg.kemkes.go.id/inagrouper/*"
  ]
  ```

- Per-header **copy control inline in the `colspan="2"` header cell**, inserted immediately after the section title text (Shadow DOM + `data-idrg-copy`, tooltip/aria “Copy {cluster_code}”, `cursor: pointer`; `white-space: nowrap` via `.idrg-header-cell`). On click, copy that cluster’s rows (`navigator.clipboard.writeText` + `execCommand` fallback) and flash copied feedback (checkmark + green + “Copied!”). Clipboard write must run in the click handler (user gesture). Use inline layout only — do not set `display:flex` on the header `td` (that collapses table width).
- **Copy all** (`.idrg-tab-action` + `data-idrg-copy-all`, stacked-pages icon) is injected **inline next to the active tab title text** (same cell/row; `white-space: nowrap` via `.idrg-tab-host`), only when that panel has at least one copyable leaf row. Hidden for empty / “No data” panels. Resolves the title via exact text node match (preferred) or `onclick`/`href` references to `dvtab_*`. Copies every cluster in the visible panel via `IdrgCluster.toFlattenedTsvAll`. Tooltip/aria uses the tab title: “Copy Procedures PDC”, “Copy Diagnosis AX”, etc.
- Debounced `MutationObserver` when MDC selection replaces panel contents.
- All extension JS bundled locally (no remotely hosted code). Classic scripts (no ES modules / no build step).
- Helpers live in `extension/shared/cluster.js` (copy of `parsePdcCluster` + TSV escape/serialize). Do not import from Netlify/`public/` at runtime.

### Copy payload

MVP copies **flattened** data (no PTD), same columns as `DEFAULT_OUTPUT_HEADER_NO_PTD`:

`Cluster_Code | Cluster_Description | ICD9CM_Code | ICD9CM_Description`

Clipboard is dual-format: `text/plain` TSV (for the web flattener / plain paste) plus `text/html` table with **inline colors/backgrounds read from the INA Grouper source cells** (so Excel / Google Sheets paste can keep row colors). Leaf rows are any two-cell rows under a cluster header (not gated on `looksLikeIcd9CmCode`, so ICD-10 diagnosis codes work).

**Never** commit or ask the user to paste passwords, session cookies, or JWTs.

## Agent working rules

- Prefer minimal, focused diffs; match existing style in `public/js` and CSS.
- Do not invent backend/API auth for INA Grouper scraping; the extension rides the user’s browser session.
- Do not commit `.env`, credentials, or copied session material.
- Only create git commits when the user explicitly asks.
- When changing parse behavior, update or verify against `mdc21.tsv` / `mdc21_cleaned.tsv` (and `public/samples/` if present).
- README is user-facing; keep `AGENTS.md` as the agent-oriented source of truth for architecture and planned work.
- Cursor extras live under `.cursor/` (skills, rules, subagents) — load them when the task matches.
- If you change `parsePdcCluster` / header regex in `public/js/parser.js`, mirror the change in `extension/shared/cluster.js`.

## Local commands

```bash
# Web app
npx --yes serve public
# or
python3 -m http.server 8080 --directory public

# Shareable extension installer zip → public/downloads/idrg-pdc-ax-copier.zip
./scripts/update-extension-installer.sh                 # repack only
./scripts/update-extension-installer.sh --bump patch    # bump manifest version, then pack
# (./scripts/pack-extension.sh is an alias for repack-only)
```

Chrome extension (dev): Chrome → Extensions → Load unpacked → select `extension/`.

Private sharing: do **not** distribute `.crx` (Chrome requires store proof). Pack the zip above; recipients use `Install (Mac).command` / `Install (Windows).bat` or Load unpacked on the bundled `extension/` folder. Installer sources live in `packaging/extension-installer/`.

## Confidence / open questions

- Post-login URL: **confirmed** — `https://inacbg.kemkes.go.id/inagrouper/index.php?XP_casemixworkshop`
- Post-login DOM for PDC/AX lists: **confirmed** — `table.invisible` / `td[colspan=2]` headers inside `#dvtab_1|2|3|5`.
- Dynamic updates: assume MDC changes replace table contents; use MutationObserver.
- Scope of MVP: per-section copy on each PDC/AX header; **copy all** beside the active tab title. PTD column remains an optional follow-up.
