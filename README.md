# iDRG MDC Parser

Client-side tool that flattens iDRG MDC / PDC cluster TSV into cleaned procedure rows. Paste or upload raw TSV, get flattened output ready to copy or download. Runs entirely in the browser — nothing is uploaded.

## What it does

Raw MDC exports nest ICD-9-CM procedure codes under PDC cluster header rows. This parser expands that hierarchy into one flat row per procedure, carrying the cluster code and description onto every leaf.

**Input** (3 columns):

| PTD | ICD9CM | ICD9CM_DESC |
| --- | --- | --- |
| `2` | `PDC P15KH Peripheral Angioplasty Proc.` | *(empty — cluster header)* |
| `2` | `39.50` | `Angioplasty or atherectomy of other non-coronary vessel(s)` |

**Output** (5 columns):

| PTD | Cluster_Code | Cluster_Description | ICD9CM_Code | ICD9CM_Description |
| --- | --- | --- | --- | --- |
| `2` | `P15KH` | `Peripheral Angioplasty Proc.` | `39.50` | `Angioplasty or atherectomy of other non-coronary vessel(s)` |

Cluster headers match `PDC <CODE> <Description>` in the `ICD9CM` column. Procedure rows that follow inherit that cluster until the next PDC header.

## Features

- Paste TSV or upload `.tsv` / `.txt`
- Live parse with debounce; stats for clusters, procedures, rows out, empty clusters
- Configurable output column header names (UI + `parseMdcTsv` options)
- Toggle whether input TSV includes a header row (skip first row vs treat as data)
- Warnings for empty clusters, codes before any PDC header, odd-looking codes
- Copy to clipboard and download as `mdc_cleaned.tsv`
- Load sample from `public/samples/mdc21.tsv`
- Keyboard: `⌘/Ctrl+Enter` re-parse · `⌘/Ctrl+Shift+C` copy output

## Project layout

```
public/
  index.html          # UI shell
  css/styles.css
  js/app.js           # UI wiring
  js/parser.js        # TSV flatten logic (ES module)
  samples/
  downloads/
    idrg-pdc-ax-copier.zip   # Shareable extension installer (pack script)
extension/            # Chrome MV3: copy PDC/AX clusters from INA Grouper
  manifest.json
  background.js
  content/
  shared/
  icons/
packaging/
  extension-installer/  # Mac/Windows helpers bundled into the zip
scripts/
  update-extension-installer.sh  # Repack zip; optional --bump / --version
  pack-extension.sh              # Alias → update-extension-installer.sh (repack only)
mdc21.tsv
mdc21_cleaned.tsv
netlify.toml
```

## Local development

Static site — no build step or dependencies.

```bash
# From the repo root, serve the public/ folder
npx --yes serve public
# or
python3 -m http.server 8080 --directory public
```

Open the printed URL (e.g. `http://localhost:3000` or `:8080`).

Because the sample loader uses `fetch`, open via a local server rather than `file://`.

## Chrome extension (INA Grouper)

Copies PDC/AX clusters from the casemix workshop UI as flattened TSV (no PTD), ready to paste into Excel or this web flattener.

Chrome blocks sideloaded `.crx` installs (`CRX_REQUIRED_PROOF_MISSING`). Share the **installer zip** instead (Load unpacked).

### Share with others

```bash
# Repack installer zip (same version)
./scripts/update-extension-installer.sh

# Bump version, then pack
./scripts/update-extension-installer.sh --bump patch   # 1.1.0 → 1.1.1
./scripts/update-extension-installer.sh --bump minor
./scripts/update-extension-installer.sh --bump major
./scripts/update-extension-installer.sh --version 1.2.0
```

That writes `public/downloads/idrg-pdc-ax-copier.zip` (also linked from the web app footer after deploy). Send that zip, or the Netlify download URL.

Recipients:

1. Unzip and **keep the folder** (Chrome loads from that path)
2. Mac: double-click `Install (Mac).command` · Windows: `Install (Windows).bat`
3. Turn on **Developer mode** → **Load unpacked** → select the `extension` folder
4. Open [INA Grouper](https://inacbg.kemkes.go.id/inagrouper); use per-cluster copy or **Copy all** on the active tab
5. Toolbar icon toggles copy controls **Off** / **On** (badge shows `OFF` when disabled)

### Local dev (from this repo)

1. Chrome → **Extensions** → enable **Developer mode**
2. **Load unpacked** → select this repo’s `extension/` folder

The extension rides your browser session — it never stores passwords or cookies.

## Deploy (Netlify)

`netlify.toml` publishes `public/` with no build command:

```toml
[build]
  publish = "public"
```

Connect the repo in Netlify, or:

```bash
npx netlify deploy --prod --dir=public
```

## Using the parser module

Core logic lives in `public/js/parser.js` and can be imported elsewhere:

```js
import { parseMdcTsv, DEFAULT_OUTPUT_HEADER } from "./parser.js";

const { tsv, rows, header, stats, warnings } = parseMdcTsv(rawText, {
  outputHeader: ["PTD", "Cluster", "ClusterDesc", "Code", "Desc"],
  hasInputHeader: true, // false = no header row; omit = auto-detect
});
```

| Export | Role |
| --- | --- |
| `parseMdcTsv(text, options?)` | Main flatten; `options.outputHeader` renames output columns; `options.hasInputHeader` controls input header skipping; returns `{ tsv, rows, header, stats, warnings }` |
| `resolveHasInputHeader` | Normalize `hasInputHeader` to `true` / `false` / `null` (auto) |
| `DEFAULT_OUTPUT_HEADER` | Default cleaned column names |
| `resolveOutputHeader` | Merge overrides with defaults (blank → fallback) |
| `normalizeText` | Strip BOM, normalize line endings |
| `splitTsvLine` | Split one TSV line (unquoted domain data) |
| `parsePdcCluster` | Parse `PDC <CODE> <Desc>` from a cell |
| `toTsv` / `escapeTsvCell` | Serialize output rows |

## Input / output notes

- Input header row: with `hasInputHeader: true` the first non-empty row is always skipped; with `false` it is never skipped; when omitted, known names (`PTD` / `ICD9CM` / `ICD9CM_DESC`) are auto-detected and skipped
- PDC header rows set the current cluster; their `ICD9CM_DESC` is ignored
- Procedure codes are expected as ICD-9-CM-like values (e.g. `39.50`, `00.66`); unusual values are kept but flagged
- Output has no trailing newline (matches reference cleaned exports)
- Cells with tabs, newlines, or quotes are TSV-escaped when writing

## License

Private / unlicensed unless you add one.
