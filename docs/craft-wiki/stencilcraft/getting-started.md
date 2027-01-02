<!-- Bajado de https://craft.wiki/apps/stencilcraft/getting-started/ el 2026-12-16 con «pnpm craft-wiki». Texto de Craft Wiki, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). No editar a mano. -->

# Getting started

## 1. Install StencilCraft

The quickest way to try StencilCraft is [ArtCraft Launcher](https://github.com/storytold/craft-launcher/releases/latest):

1. Open ArtCraft Launcher and enable **Developer Builds** if StencilCraft is not yet listed under stable releases.

2. Find **StencilCraft** and press **Install**.

To download a nightly package by hand or build from source, see [Install and update](https://craft.wiki/apps/stencilcraft/install-update/).

## 2. Open or start a document

When StencilCraft opens, you can start on a blank canvas or open an existing **.stencilcraft** file from **File › Open…**.

If you cloned the repository or want a ready-made layout to inspect, try one of the bundled examples in `examples/`:

- `starter.stencilcraft`

- `stencil-frame.stencilcraft`

- `poster.stencilcraft`

You can also generate the canonical starter document from the command line:

```
stencilcraft-cli make-starter --out starter.stencilcraft
```

## 3. Import or draw your design

- Use the shape tools in the toolbar to draw rectangles, rounded rectangles, ellipses, polygons and stars, or select existing shapes with click, box or lasso selection.

- Choose **File › Import…** to bring in an SVG, DXF or raster image (which you can trace into cut contours).

- Adjust dimensions, position and operation settings in the **Inspector** on the right.

## 4. Check kerf compensation

Turn on **Kerf preview** to see how your paths shift when compensated for blade or laser beam width. Pick **miter**, **round** or **bevel** joins depending on your material and corner sharpness.

## 5. Preview in Make

Switch from **Design** to **Make** to review your cut operations and run a live dry-run of the toolpath before exporting or sending anything to hardware.

## 6. Save and export

- Press **Ctrl+S** (**⌘S** on a Mac) to save your project as a **.stencilcraft** file.

- Export cut-ready output as **SVG**, **DXF (R14)** or **G-code** from the **File** menu, or run batch exports with `stencilcraft-cli`.

## Next steps

- [Workflows](https://craft.wiki/apps/stencilcraft/workflows/): sheet tiling, Pathfinder, replicate, G-code profiles and connecting an AI assistant.

- [Troubleshooting](https://craft.wiki/apps/stencilcraft/troubleshooting/): common issues and current development limitations.
