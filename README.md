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
    mdc21.tsv
    mdc21_cleaned.tsv
extension/            # Chrome MV3: copy PDC/AX clusters from INA Grouper
  manifest.json
  background.js       # Toolbar click on/off toggle
  content/
  shared/
  icons/
mdc21.tsv             # Repo sample (same as public sample)
mdc21_cleaned.tsv     # Expected cleaned output
netlify.toml          # Static publish: public/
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

1. Open Chrome → **Extensions** → enable **Developer mode**
2. **Load unpacked** → select the repo’s `extension/` folder
3. Log in to [INA Grouper](https://inacbg.kemkes.go.id/inagrouper) and open a PDC or AX tab
4. Use **Copy section** on a cluster header, or **Copy all** next to the active tab title
5. Click the extension icon in the toolbar to turn copy controls **Off** / **On** (badge shows `OFF` when disabled)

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
