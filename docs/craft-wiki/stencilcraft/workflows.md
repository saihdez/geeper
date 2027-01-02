<!-- Bajado de https://craft.wiki/apps/stencilcraft/workflows/ el 2026-12-16 con «pnpm craft-wiki». Texto de Craft Wiki, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). No editar a mano. -->

# Workflows

On a Mac, use **⌘** in place of **Ctrl** in keyboard shortcuts.

## Design and Make

StencilCraft splits work into two stages:

- **Design**: import vectors or raster images, draw and arrange shapes, run Pathfinder booleans, replicate patterns, edit paths and preview kerf offsets.

- **Make**: review cut operations and run a live dry-run of the machine command stream before exporting or sending a job to a cutter.

## Kerf compensation

Cutters and lasers remove a thin strip of material (the kerf) along every path. StencilCraft offsets closed contours to compensate for that width while keeping corners predictable:

- **Miter** joins keep sharp outside corners up to a miter limit.

- **Round** joins roll smoothly around outside corners.

- **Bevel** joins clip sharp outside corners cleanly.

Toggle **Kerf preview** in the desktop app to inspect the compensated geometry before exporting, or apply kerf headlessly with `stencilcraft-cli run --apply-kerf <mm>`.

## Sheet tiling

When a design is wider or taller than your material sheet or cutting mat, StencilCraft can split it into numbered tiles:

- Set the sheet dimensions (`W×H` in millimetres) and optional edge overlap.

- Enable **registration marks** to stamp corner alignment brackets and overlap guides onto each tile so pieces line up accurately during assembly.

- Generate a single overview SVG of every tile before cutting with `stencilcraft-cli tile-preview`.

## Path editing and geometry tools

StencilCraft’s engine supports a full set of cut-preparation operations (available in the app, via `stencilcraft-cli run --command`, and through MCP):

- **Pathfinder**: union, difference, subtract-all, intersect, exclude (XOR), divide, trim, merge, crop, outline and minus-back.

- **Replicate and offset**: side, array, fill, mirror and rotate copies, plus contour offsets.

- **Path operations**: break, join, close, average nodes, merge nodes, delete nodes, switch corner/smooth nodes and line/curve segments, simplify within a millimetre tolerance, and outline stroke.

- **Compound paths and visibility**: make or release compound paths, lock shapes against edits, and hide shapes so they are excluded from exports and cuts.

- **Image tracing and text**: trace placed raster images into cut contours, remove backgrounds, and add text or monograms converted to cuttable outlines.

## Export formats

| Format | Notes |
| --- | --- |
| SVG | Clean vector paths (also `.svgz`) for cutters, plotters and other vector editors |
| DXF | DXF R14 output for CAD tools, CNC routers and laser controllers |
| G-code | Configurable feed rate (mm/min), cut and engrave power (0–1000), passes, ramp and `M3`/`M4` |
| PDF | Printable layout and registration-mark sheets |

## Use it with an AI assistant

> **New to this?:** [Connect an AI assistant](https://craft.wiki/apps/connect-ai/overview/) walks you through setting up an MCP server step by step.

StencilCraft’s command-line tool, `stencilcraft-cli`, includes an [MCP](https://modelcontextprotocol.io) server (`stencilcraft-cli mcp`) so Claude and other AI assistants can open documents, edit shapes, apply kerf, tile sheets, run machine dry-runs and export files.

Add it to Claude Code:

```
claude mcp add stencilcraft -- stencilcraft-cli mcp
```

### Drive the open desktop window

By default, `stencilcraft-cli mcp` runs in a private headless session. To let an assistant edit the document you have open on screen (with live repaints and undo support):

1.
Start the desktop app with its local control socket enabled:

```
stencilcraft --control 7979
```

2.
Point the MCP server at that port:

```
stencilcraft-cli mcp --control 7979
```

The control socket listens on `127.0.0.1` only and has no authentication, so only enable `--control` on a trusted machine.

## Command-line workflows

`stencilcraft-cli` also works directly in scripts and build pipelines. Run `stencilcraft-cli help` for the full list of flags.

| Command | What it does |
| --- | --- |
| `make-starter --out <file>` | Write the canonical starter `.stencilcraft` document |
| `import --in <file> --out <doc>` | Import SVG, DXF, PDF, EPS, AI vectors or place a raster image |
| `trace --in <image-or-doc> --out <doc>` | Trace a placed raster image into cut contours |
| `run --in <doc> ... --export <out>` | Apply kerf, tiling or `--command` edits and export SVG, DXF or G-code |
| `tile-preview --in <doc> --sheet WxH --out <page.svg>` | Render all tiled sheets onto one labelled preview SVG |
| `cut --in <doc> [--model <id>] ...` | Run machine cut preparation and dry-run (without `--device`) |
| `machines [--json]` | List supported cutter profiles in the machine catalog |
| `mcp [--control <port>]` | Start the MCP / JSON-lines stdio server (headless or bridged to the app) |

Example pipeline applying 0.15 mm kerf and exporting G-code:

```
stencilcraft-cli run \
--in design.stencilcraft \
--apply-kerf 0.15 \
--export design.gcode
```
