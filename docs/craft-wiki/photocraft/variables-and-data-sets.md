<!-- Bajado de https://craft.wiki/apps/photocraft/variables-and-data-sets/ el 2026-12-16 con «pnpm craft-wiki». Texto de Craft Wiki, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). No editar a mano. -->

# Variables, data sets and preflight

Variables and data sets let you turn one layered PhotoCraft document into many variations—such as localized banners, product cards, or social graphics—by binding layer visibility, text, and images to named slots and driving them from a table or CSV file.

## Define variables

Choose **Image › Variables › Define…** (`image.variables.define`) to bind variables to layers in the open document. Each variable has a unique name, a target layer ID, and one of three types:

| Type | Parameter `type` | What it changes |
| --- | --- | --- |
| **Visibility** | `visibility` | Shows (`true`) or hides (`false`) the bound layer |
| **Text Replacement** | `textReplacement` | Replaces the text on a type layer while preserving the first character and paragraph formatting |
| **Pixel Replacement** | `pixelReplacement` | Replaces a raster layer’s pixels with an image file |

For **Pixel Replacement**, you can also set how the replacement image fits the layer’s bounds (or the document bounds if the layer is empty):

- `method`: `fit` (default; scale to fit inside the bounds, keeping aspect ratio), `fill` (scale to cover the bounds, keeping aspect ratio), `asIs` (keep original pixel dimensions), or `conform` (stretch to match the bounds).

- `align`: `center` (default), `topLeft`, `topCenter`, `topRight`, `centerLeft`, `centerRight`, `bottomLeft`, `bottomCenter`, or `bottomRight`.

- `clip`: `true` or `false` (default `false`); crops the placed image to the layer’s bounds.

> **Pixel Replacement does not update smart object layers:** Pixel Replacement only replaces pixels on a plain raster layer. If the bound layer is a **Smart Object**—including layers created by `doc.place` or `file.placeEmbedded` with default settings—applying or exporting data sets silently leaves the original pixels unchanged and returns no error or warning (tracked in [#18043](https://github.com/storytold/photocraft/issues/18043)).

To use Pixel Replacement on a placed image:

- Pass `"smartObject": false` when calling `doc.place` or `file.placeEmbedded`, or

- Rasterize the layer first with **Layer › Rasterize › Smart Object** (`layer.rasterize.smartObject`).

In automation scripts, `variables.list` returns the current definitions, data sets, and active index (`{defs, dataSets, active}`). `document.inspect` (and `doc.inspect`) also includes a `variables` summary.

## Create and apply data sets

A data set is a named row of values, one per variable.

- **Edit data sets**: open **Image › Variables › Data Sets…** (`image.variables.dataSets`). From the command line or JSON-lines RPC, pass `{dataSets: [...], append?: true}` (`append` defaults to `false`, replacing existing sets).

- **Apply a data set**: choose **Image › Apply Data Set…** (`image.applyDataSet`) with `{"name": "..."}` or `{"index": 0}`. Applying a data set records a single **Apply Data Set** step in History.

Keep these rules in mind when applying data sets:

- **Locked text layers**: if a data set includes a **Text Replacement** value for a type layer with **Lock All** enabled, nothing in the data set is applied and PhotoCraft fails with `"Could not apply data set because the layer is locked."`. (Visibility and Pixel Replacement variables still apply to locked layers.)

- **Missing replacement files**: if a Pixel Replacement image file cannot be found, nothing in the data set is applied and PhotoCraft fails with `"Could not apply data set because the replacement file was not found."`.

- **Relative image paths**: relative Pixel Replacement paths resolve relative to the saved document’s folder. If the document has never been saved, relative paths are refused. Network share paths are refused unless they share the document’s own network share.

## Import data sets from CSV

Choose **File › Import › Variable Data Sets…** (`file.import.variableDataSets`, or `doc.importDataSets` under automation roots) to load rows from a delimited text file.

- **Define variables first**: the document must already have at least one variable defined before importing, otherwise the import fails with `no variables in document`.

- **Encoding and delimiters**: PhotoCraft strips a leading UTF-8 BOM automatically and defaults to comma `,` separation (pass `delimiter` to override it, for example `"\t"` for TSV).

- **Visibility values**: only `true` (case-insensitive, surrounding whitespace ignored) sets visibility on. Other values (`false`, `yes`, `1`, `on`) import as `false`.

### First-column naming rule

In PhotoCraft 0.23.1, the first column header controls how imported data sets are named:

- **Empty first header or `DataSet`** (case-insensitive, e.g. `,Title,Badge` or `DataSet,Title,Badge`): PhotoCraft treats column 1 as the **data-set name** column and does not assign it to any variable. Rows with a blank first cell fall back to `Data Set N`.

- **Variable name in the first header** (e.g. `Title,Badge`): every column feeds its matching variable, and PhotoCraft names the imported sets `Data Set 1`, `Data Set 2`, and so on.

Replacing this header inference with an explicit first-column naming option is tracked in [#13928](https://github.com/storytold/photocraft/issues/13928).

## Export data sets as files

Choose **File › Export › Data Sets as Files…** (`file.export.dataSetsAsFiles`, or `doc.exportDataSets` under automation roots) to apply each data set in turn and write a flattened file per variation, leaving your open document unchanged.

| Parameter | Default | What it does |
| --- | --- | --- |
| `dir` | *(required)* | Output directory for exported files |
| `format` | `"png"` | Output format extension (such as `png`, `jpg`, `webp`, `psd`) |
| `dataSets` | All sets | Optional list of data set names to export |
| `naming` | `"{name}"` | Filename template supporting `{name}`, `{index}` (zero-padded 1-based, e.g. `001`), and `{document}` |
| `missingImage` | `"error"` | When a Pixel Replacement image is missing: `"error"` stops with an error, `"skip"` omits the set and lists it in `skipped`, `"stop"` ends cleanly and returns `stopped: {name, index, remaining, error}` |
| `start` | `0` | 0-based index to resume an export (for example `stopped.index + 1`), preserving `{index}` numbering |

PhotoCraft plans the entire batch before writing any file. If two data sets resolve to the same sanitized filename (case-insensitively), the export fails up front—include `{index}` in `naming` to keep filenames unique.

## Automation roots (`serve` and `mcp`)

When you run `photocraft-cli serve` or `photocraft-cli mcp` with `--automation-read-root` and `--automation-write-root`, PhotoCraft runs in a confined workspace and disables ambient `file.*` commands (and several `layer.smartObjects.*` commands) with `uses ambient filesystem paths and is disabled; use capability-scoped document methods`.

Use the capability-scoped methods and safe commands instead:

| Ambient command (blocked under roots) | Use under automation roots |
| --- | --- |
| `file.open` | `doc.open` |
| `file.save`, `file.saveAs` | `doc.save` |
| `file.placeEmbedded` | `doc.place` (supports `"smartObject": false`) |
| `layer.smartObjects.replaceContents` | `doc.replaceSmartObject` |
| `file.import.variableDataSets` | `doc.importDataSets` (`{path, delimiter?, index?}`) |
| `file.export.dataSetsAsFiles` | `doc.exportDataSets` (`{dir, format?, dataSets?, naming?, missingImage?, start?, index?}`) |
| `file.export.layersToFiles` | `doc.exportLayers` |
| `layer.smartObjects.rasterize` *(see [#18044](https://github.com/storytold/photocraft/issues/18044))* | `layer.rasterize.smartObject` via `engine.execute` |

Safe `file.*` commands that do not take arbitrary host paths—such as `file.new`, `file.close`, `file.fileInfo`, `file.automate.fitImage`, and `file.scripts.deleteAllEmptyLayers`—remain enabled under automation roots.

> **Pixel Replacement under confined automation roots:** In confined `serve` and `mcp` sessions, `image.applyDataSet` and `doc.exportDataSets` validate any stored Pixel Replacement image paths against the automation gate and refuse them (since stored paths could point outside the read root). Under automation roots, use **Text Replacement** and **Visibility** variables with `doc.exportDataSets`, swap Smart Object contents per variation with `doc.replaceSmartObject` + `doc.save`, or run Pixel Replacement data sets with `photocraft-cli run` (which trusts local CLI paths).

## Memory preflight and pre-export checks

Unlike [DesignCraft](https://craft.wiki/apps/designcraft/workflows/#check-before-you-print), PhotoCraft does not have a print/layout **Preflight** panel. In PhotoCraft, **preflight** refers to memory-budget checks before decoding files or running filters, along with the pre-checks performed before exporting a batch.

### Import memory preflight

Before decoding a PSD, PSB, or layered TIFF, PhotoCraft estimates the pixel and scratch memory needed and compares it against the machine’s available RAM and hard limit:

- **Soft limit**: if the estimate exceeds the automatic allowance but fits within the hard limit, PhotoCraft pauses and asks for confirmation.

- On the CLI (`convert`, `info`, `run`, `batch`), pass `--approve-high-memory`.

- In `serve` (`doc.open`, `doc.place`) or MCP, pass `"approveHighMemory": true`. When refused without approval, the JSON error includes `required`, `softLimit`, `hardLimit`, and `availableRam` (when measurable) so scripts can decide whether to retry with approval.

- In interactive UI automation, use `file.approveMemory` (`{"id": <preflightId>, "approve": true}`).

- **Hard limit**: if the estimate exceeds `hardLimit`, PhotoCraft refuses the import and no flag can override it. See [Troubleshooting](https://craft.wiki/apps/photocraft/troubleshooting/#a-file-wont-open-cannot-be-admitted--hard-limit) if small files fail to open.

### Working memory in containers

Filters also reserve a working-memory budget before running. In memory-constrained Linux containers (such as Docker), cgroup limits below roughly 2 GiB can cause filters like **Smart Sharpen** or **Gaussian Blur** to fail with `"not enough working memory for this operation"` even on small images ([#18045](https://github.com/storytold/photocraft/issues/18045)). Give headless filter containers at least 2.1 GB of memory when possible.

### Pre-export checklist for data-set batches

Before running a batch export with `doc.exportDataSets` or `file.export.dataSetsAsFiles`:

1. **Save the document** first if any Pixel Replacement value uses a relative path.

2. **Rasterize Smart Objects** (or place with `"smartObject": false`) for any layer driven by Pixel Replacement.

3. **Include `{index}` in `naming`** if sanitized data set names could collide.

4. **Set `missingImage`** (`"skip"` or `"stop"`) if a large batch should continue or resume when an image path is missing.

## More detail

- [Automation and AI agents](https://craft.wiki/apps/photocraft/automation/): `photocraft-cli` subcommands and MCP setup.

- [Control protocol](https://github.com/storytold/photocraft/blob/main/docs/control-protocol.md): headless `serve` methods and memory error fields.
