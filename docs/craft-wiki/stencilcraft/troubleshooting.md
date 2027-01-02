<!-- Bajado de https://craft.wiki/apps/stencilcraft/troubleshooting/ el 2026-12-16 con «pnpm craft-wiki». Texto de Craft Wiki, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). No editar a mano. -->

# Troubleshooting

## StencilCraft doesn’t open

If the window fails to open, check that your graphics driver is up to date. On Linux Wayland sessions, if a window fails to initialize or file dialogs misbehave, try launching under XWayland:

```
WAYLAND_DISPLAY= stencilcraft
```

If you are running on a headless machine or virtual machine without a GPU, you can still use `stencilcraft-cli` for imports, kerf compensation, tiling, dry-runs and exports.

## An imported SVG looks incomplete

StencilCraft handles common SVG paths, basic shapes, groups, transforms and styles. Some advanced SVG features are still in progress:

- Complex CSS stylesheets and external `<use>` references

- Automatic `<text>`-to-outline conversion on import

- Clipping paths, masks and SVG filters

As a workaround, convert text to paths and flatten masks or filters in your vector editor (such as [VectorCraft](https://craft.wiki/apps/vectorcraft/overview/)) before importing the SVG into StencilCraft.

## Cutters and hardware transport

The **Make** view and `stencilcraft-cli cut` support documented device command streams and live dry-runs today. Direct hardware transports beyond dry-run and opt-in serial (such as USB bulk and Bluetooth) are still under development. Until your machine’s direct transport is supported, export **SVG**, **DXF** or **G-code** and send that file with your machine’s controller.

## Current limitations

StencilCraft is in active early development. A few notable items are still on the roadmap:

- Interactive on-canvas node editing gestures (the underlying path editing commands already work via `stencilcraft-cli` and MCP).

- Automatic stencil bridge generation (to keep inner counters attached) and overlap merging of tiled sheets.

- Automatic optical sensor alignment for print-and-cut (printable registration marks are supported).

- WebAssembly browser builds.

See [ROADMAP.md](https://github.com/storytold/stencilcraft/blob/main/ROADMAP.md) and [docs/gaps.md](https://github.com/storytold/stencilcraft/blob/main/docs/gaps.md) in the repository for current progress.

## Locked or hidden shapes won’t edit or export

- **Locked** shapes reject all editing commands and are skipped by selections until unlocked.

- **Hidden** shapes are excluded from SVG, DXF, G-code, tiling and cut output until made visible again.

## Still stuck?

- Ask in the [ArtCraft Discord](https://discord.gg/artcraft).

- [Report a bug on GitHub](https://github.com/storytold/stencilcraft/issues). Include your operating system, build version (or commit hash if built from source) and, if possible, a minimal `.stencilcraft` or SVG file that reproduces the issue.
