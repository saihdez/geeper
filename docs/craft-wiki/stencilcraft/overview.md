<!-- Bajado de https://craft.wiki/apps/stencilcraft/overview/ el 2026-12-16 con «pnpm craft-wiki». Texto de Craft Wiki, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). No editar a mano. -->

# StencilCraft

StencilCraft is a desktop studio for preparing vinyl, stencil and laser cut jobs. You import or draw vector shapes, preview kerf compensation, tile designs that are larger than your cutting bed, inspect a live dry-run in the **Make** view, and export clean SVG, DXF or G-code files. It runs offline with no account or cloud dependency on Windows, macOS, Linux and FreeBSD. It is free and open source (MIT or Apache-2.0), and made by the ArtCraft team.

> **Early and changing fast:** StencilCraft is in active development and does not have a stable release yet. Developer Builds (nightlies) are available through ArtCraft Launcher and GitHub Releases, or you can build from source. Expect missing pieces, keep copies of your work, and report bugs on [GitHub](https://github.com/storytold/stencilcraft/issues) or [Discord](https://discord.gg/artcraft).

## What it does

- **Design → Make workflow**: lay out and edit shapes on the canvas, then switch to **Make** to review cut operations and run a live machine dry-run before cutting.

- **Kerf compensation**: offset closed contours for blade or beam width with miter, round or bevel joins, and preview the compensated path directly on the canvas.

- **Sheet tiling**: split oversized designs across multiple sheets with configurable overlap and corner registration marks, or render a single labelled tiling preview page.

- **Vector editing and layout**: Pathfinder boolean operations, offsets, compound paths, path simplification, stroke outlining, replicate (side, array, fill, mirror and rotate copies), text and monograms, and raster image tracing.

- **Headless CLI and AI automation**: `stencilcraft-cli` runs batch exports, tiling, dry-runs and an MCP server, either headlessly or bridged to the open desktop window.

## Your files

StencilCraft saves your work in plain-JSON **.stencilcraft** documents (format v2), which are easy to inspect, version-control and share.

It imports SVG, SVGZ, DXF, PDF, EPS, AI and raster images (for tracing), and exports **SVG**, **DXF (R14)**, **G-code**, **PDF** and raster previews.

## What you need

- Windows (64-bit, ARM64 or 32-bit), macOS (Apple silicon or Intel), Linux, or FreeBSD 15.1 or later.

- No account or internet connection required to run.

## Guides

- [Getting started](https://craft.wiki/apps/stencilcraft/getting-started/): install StencilCraft, open a starter project, preview kerf and export your first cut file.

- [Install and update](https://craft.wiki/apps/stencilcraft/install-update/): install Developer Builds through ArtCraft Launcher, download packages by hand, or build from source.

- [Create a rosette and decorative label](https://craft.wiki/apps/stencilcraft/create-geometric-and-label-artwork/): two step-by-step artwork exercises.

- [Workflows](https://craft.wiki/apps/stencilcraft/workflows/): kerf compensation, tiling, path tools, exports, the CLI and AI assistants.

- [Troubleshooting](https://craft.wiki/apps/stencilcraft/troubleshooting/): fix common problems and check current limitations.

[StencilCraft on GitHub](https://github.com/storytold/stencilcraft)
