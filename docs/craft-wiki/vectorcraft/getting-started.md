<!-- Bajado de https://craft.wiki/apps/vectorcraft/getting-started/ el 2026-12-16 con «pnpm craft-wiki». Texto de Craft Wiki, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). No editar a mano. -->

# Getting started

This guide takes you through a first project in about 15 minutes. You make a badge with a rounded gradient background, a faded logo, a circle, a star, a wavy line and a line of type, save it as a VectorCraft file and export it as a PNG and an SVG. The following image shows the badge you make in this guide, as exported to PNG.

## 1. Install VectorCraft

The quickest way is [ArtCraft Launcher](https://github.com/storytold/craft-launcher/releases/latest): install it, then press **Install** on VectorCraft’s card. To download VectorCraft on its own, see [Install and update](https://craft.wiki/apps/vectorcraft/install-update/).

Open VectorCraft. With no document open, it shows the Home screen.

### Use the Home screen

The Home screen is titled **Welcome to VectorCraft** and has these parts:

| Part | What it does |
| --- | --- |
| **New file** | Opens the New Document window. |
| **Open** | Opens a file you already have. |
| **Recent Files** | Lists up to six of the files you used last, each with its name and folder. Click one to open it. The list is not shown while there are no recent files. |
| **Quickly start a new file** | Makes a document from a preset in one click. The cards are **Letter**, **A4**, **Web 1920×1080**, **Phone 390×844**, **Postcard** and **Social Square Post 1080×1080**. |
| **Community** | Holds the **Join our Discord** button and links to the ArtCraft website, VectorCraft on getartcraft.com and the VectorCraft repository on GitHub. |

To return to the Home screen while documents are open, click the **Home** button (the house icon) at the left end of the menu bar. Click a document tab to go back to that document. If you turn off **Show The Home Screen When No Documents Are Open** in the General section of [Preferences](https://craft.wiki/apps/vectorcraft/preferences/), the window stays empty when no document is open, and the Home button still opens the screen.

## 2. Tour the window

The window has the same layout on every platform. The following screenshot shows the badge from this guide with the wavy line selected, and numbers the main areas of the window to match the list after it.

1. **Menu bar**: holds the File, Edit, Object, Type, Select, Effect, View, Window and Help menus. The search button and the **Essentials** workspace menu are at its right end.

2. **Control bar**: shows the fill, stroke, stroke weight, opacity and alignment of the selection. The Essentials workspace hides it; choose **Window → Control** to show it.

3. **Document tab**: shows the document name, the zoom level, the color mode and the view. Each open document has its own tab.

4. **Tools panel**: holds the drawing and editing tools. A button with a small triangle in its corner holds a group of tools; press and hold it to see the others. The Fill and Stroke boxes are near the bottom.

5. **Canvas and artboard**: the artboard is the white page that prints and exports. You can draw outside it on the gray canvas.

6. **Contextual Task Bar**: shows buttons for likely next actions on the selection, such as **Edit Path**, **Simplify** and **Duplicate**. Turn it off with **Window → Contextual Task Bar**.

7. **Panel icons**: each icon opens a panel, such as Swatches, Brushes, Stroke or Character, beside the dock.

8. **Panel dock**: shows the **Properties**, **Layers** and **Libraries** panels as tabs. Properties shows the settings of whatever is selected.

9. **Hint line**: lists what the active tool does with a click, a drag and the modifier keys.

10. **Status bar**: shows the zoom, the view rotation, the artboard navigator, the active tool and the pointer position.

Every panel is on the **Window** menu. To find any command by name, choose **Help → Search Commands…** (**Ctrl+Shift+/**, or **Cmd+Shift+/** on macOS) and type part of its name. Find any command describes the search box.

## 3. Create a document

1. Choose **File → New…** (**Ctrl+N**, or **Cmd+N** on macOS), or press **New file** on the Home screen.

2. In the New Document window, choose the **Social** tab and then the **Social Square Post 1080×1080** card.

3. In the name field at the top of **PRESET DETAILS**, type `Badge`.

4. Press **Create**.

The new document opens with one 1080 × 1080 px artboard. Double-clicking a preset card also creates the document.

The following screenshot shows New Document the first time it opens, on the Print tab with the Letter card selected. After you create a document, New Document opens on the Recent tab.

The tabs across the top are **Recent**, **Saved**, **Mobile**, **Web**, **Print**, **Film & Video**, **Art & Illustration**, **Branding** and **Social**. Choosing a card fills in **PRESET DETAILS**. The defaults in the following table are those of the Letter card on the Print tab.

| Option | Default | What it sets |
| --- | --- | --- |
| **Name** | Untitled-1 | The document name shown on its tab. |
| **Width** and **Height** | 612 pt × 792 pt | The size of each artboard. |
| **Units** | Points | The units of the rulers and size fields. |
| **Orientation** | Portrait | Portrait or landscape. |
| **Artboards** | 1 | The number of artboards. |
| **Bleed** | 0 pt | The area outside the artboard that prints, on each side. The link button keeps the four sides equal. |
| **Background Contents** | Transparent | Transparent or White. |
| **Color Mode** | CMYK Color | The color mode of the document. |
| **Raster Effects** | High (300 ppi) | The resolution of raster effects. |
| **Preview Mode** | Default | Default, Pixel or Overprint. |

**Color Mode**, **Raster Effects** and **Preview Mode** are under **Advanced Options**. The Mobile, Web, Film & Video, Art & Illustration and Social presets use RGB Color. The Mobile, Web, Film & Video and Social presets use Screen (72 ppi) for Raster Effects.

> **Tip:** The save button beside the name field saves the current settings as a preset on the **Saved** tab. **More Settings** shows the same options as a form, with the artboard layout, spacing and columns for several artboards.

## 4. Make the background

The background is a square with rounded corners and a gradient fill, with a logo placed on it and faded. This guide uses the VectorCraft app icon, [vectorcraft.svg](https://github.com/storytold/vectorcraft/blob/main/assets/app-icon/vectorcraft.svg). Any logo file works, for example an SVG, PDF or PNG file.

1. Choose the **Rectangle Tool** (M) and drag from the top-left corner of the artboard to the bottom-right corner. This square becomes the background.

2. In the **Transform** section of the Properties panel, type `236` in **Corner Radius** and press Enter. The square gets rounded corners, like an app icon.

3. Choose **Window → Gradient** to open the Gradient panel. With the square still selected, open the **Presets** list and choose **Sunset** under **Sky Gradients**. The fill of the square changes to a gradient of deep violet, coral and amber.

4. In the **Angle** field of the Gradient panel (beside the rotate icon), type `-90` and press Enter. The violet end of the gradient moves to the top of the square.

5. In the **Appearance** section of the Properties panel, click the **Stroke** swatch and choose **[None]**. The black outline of the square is removed.

6. Choose **File → Place…** (**Ctrl+Shift+P**, or **Cmd+Shift+P** on macOS), pick the logo file, and press **Place** in the Place dialog. VectorCraft places the logo in the middle of the view and selects it.

7. In the **Transform** section of the Properties panel, type `1080` in **W** and in **H**, then `540` in **X** and in **Y**. The logo now covers the whole square. The VectorCraft icon is a rounded square with the same corners as the background, so their edges line up.

8. In the **Appearance** section of the Properties panel, type `12` in **Opacity** and press Enter. The logo fades into the gradient.

9. Choose **Select → Deselect** (**Ctrl+Shift+A**, or **Cmd+Shift+A** on macOS), then press D. The shapes you draw next get a white fill and a 1 pt black stroke instead of the gradient.

The following screenshot shows the logo after steps 7 and 8.

An SVG logo is placed as a group of its paths, which you can edit like the rest of the artwork. [Fill, stroke and color](https://craft.wiki/apps/vectorcraft/fill-stroke-and-color/) covers gradients and opacity, and [Open and save files](https://craft.wiki/apps/vectorcraft/open-and-save-files/#place-a-file-instead-of-opening-it) covers the Place options.

## 5. Draw shapes and a path

New objects get a white fill and a 1 pt black stroke until you change them. The hint line shows the keys each tool takes: with a shape tool, **Shift+drag** keeps the proportions, **Alt+drag** (**Option+drag** on macOS) draws from the center, and a click lets you enter an exact size.

1. Choose the **Ellipse Tool** (L) and Shift+drag a circle in the middle of the square.

2. Press and hold the Rectangle tool’s button to open its group, and choose the **Star Tool**. Drag outward from the center of the circle to draw a star.

3. Choose the **Pen Tool** (P) to draw a wave below the circle:

4. Click once at the left to place a corner point.

5. Click a little to the right and drag up to place a smooth point.

6. Click further right and drag down to place another smooth point.

7. Click at the right end, then press Enter to finish the path.

The following screenshot shows the shapes and the pen path before any color is added.

> **Note:** Clicking the first point of a path with the Pen tool closes it. [Draw and edit paths](https://craft.wiki/apps/vectorcraft/draw-and-edit-paths/) covers the Pen, Curvature and Pencil tools in detail.

### Move around the canvas

To look at a part of the artwork more closely, or to see all of it again, change the view:

- Pan: hold Space and drag, with any tool. You can also choose the **Hand Tool** (H) and drag.

- Zoom with the Zoom tool: choose the **Zoom Tool** (Z). Click to zoom in, and **Alt+click** (**Option+click** on macOS) to zoom out. With **Animated Zoom** and **GPU Performance** on in **Preferences → Performance** (both are on by default), drag right or left to zoom in or out, or hold the mouse button to keep zooming. With either one off, drag across an area to zoom into it.

- Zoom with the keyboard: **View → Zoom In** is **Ctrl+=** (**Cmd+=** on macOS), and **View → Zoom Out** is **Ctrl+-** (**Cmd+-** on macOS).

- Fit the artboard: **View → Fit Artboard in Window** (**Ctrl+0**, or **Cmd+0** on macOS) shows the whole artboard. **View → Fit All in Window** (**Ctrl+Alt+0**, or **Cmd+Option+0** on macOS) shows every artboard, and **View → Actual Size** (**Ctrl+1**, or **Cmd+1** on macOS) shows the artwork at 100%.

- Use the status bar: choose a zoom level, **Fit on Screen** or **Fit All** from the zoom list at the left end of the status bar. The artboard navigator beside it has First, Previous, Next and Last buttons and a list of the artboards by number and name. Choosing an artboard there fits it in the window.

[Set up a document and artboards](https://craft.wiki/apps/vectorcraft/set-up-documents-and-artboards/) covers rulers, guides and the other view options.

## 6. Color the shapes

Each object has a fill (the inside) and a stroke (the outline). The Fill and Stroke boxes near the bottom of the Tools panel show them, and the box in front receives the color you pick. Press X to bring the other box to the front.

1. Choose the **Selection Tool** (V) and click the circle.

2. Choose **Window → Swatches** to open the Swatches panel.

3. With the Fill box in front, click the **[None]** swatch (the white tile with a red slash) to remove the fill.

4. Press X to bring the Stroke box to the front, click the White swatch, and type a stroke weight of `10` in the **Stroke** field of the Properties panel. The circle becomes a white ring.

5. Color the other objects the same way. In the example, the star has an Orange Red fill and a White stroke with a weight of `10`.

6. Select the wave, set its fill to **[None]** and its stroke to White, and type a stroke weight of `14` in the **Stroke** field.

You can also color a selected object from the **Appearance** section of the Properties panel: click the **Fill** or **Stroke** swatch there and pick a color.

| Key | What it does |
| --- | --- |
| **X** | Brings the Fill or the Stroke box to the front. |
| **Shift+X** | Swaps the fill and stroke of the selection. |
| **D** | Gives the selection a white fill and a 1 pt black stroke. Type gets a black fill and no stroke. |

[Fill, stroke and color](https://craft.wiki/apps/vectorcraft/fill-stroke-and-color/) covers gradients, the Stroke panel and recoloring.

### Undo a step

**Edit → Undo** (**Ctrl+Z**, or **Cmd+Z** on macOS) undoes a step, and **Edit → Redo** (**Ctrl+Shift+Z**, or **Cmd+Shift+Z** on macOS) redoes it. The Edit menu names the step that each command undoes or redoes.

To go back several steps at once, choose **Window → History**. The History panel lists the steps of the document, starting with **Open**. Click a row to return the document to that state, and click a later row to go forward again. [Customize the workspace](https://craft.wiki/apps/vectorcraft/customize-the-workspace/) covers the History panel.

## 7. Add a line of type

1. Choose the **Type Tool** (T) and click inside the circle, below the star. VectorCraft places a line of placeholder text with all of it selected.

2. Type `Hello!` to replace the placeholder.

3. Press Esc. VectorCraft stops editing the text and switches to the Selection tool, with the type object still selected.

4. In the **Character** section of the Properties panel, choose a bold style and a size of `110 pt`, and set the fill to White.

5. Drag the type to center it under the star.

> **Tip:** Dragging with the Type tool, instead of clicking, draws a frame for area type that wraps inside it. [Add and style type](https://craft.wiki/apps/vectorcraft/add-and-style-type/) covers area type, type on a path and the Character and Paragraph panels.

## 8. Arrange and group

Objects stack in the order you draw or place them, so the last one is in front. The Layers panel lists them from front to back.

1. With the Selection tool, click the white ring of the circle, then Shift+click the star and the type to add them to the selection.

2. Choose **Object → Group** (**Ctrl+G**, or **Cmd+G** on macOS). The three objects now move and scale together.

3. Choose the **Layers** tab in the panel dock. **Layer 1** lists the group, the wave, the logo and the rounded rectangle.

To change the stacking order, select an object and choose a command from **Object → Arrange**:

| Command | Windows and Linux | macOS |
| --- | --- | --- |
| **Bring to Front** | Ctrl+Shift+] | Cmd+Shift+] |
| **Bring Forward** | Ctrl+] | Cmd+] |
| **Send Backward** | Ctrl+[ | Cmd+[ |
| **Send to Back** | Ctrl+Shift+[ | Cmd+Shift+[ |

**Object → Ungroup** (**Ctrl+Shift+G**, or **Cmd+Shift+G** on macOS) separates a group again. [Arrange, group and align](https://craft.wiki/apps/vectorcraft/arrange-group-and-align/) covers locking, hiding and the Align panel.

## 9. Save a VectorCraft file

1. Choose **File → Save** (**Ctrl+S**, or **Cmd+S** on macOS).

2. The first time, a save dialog opens. Choose the VectorCraft file type, name the file `Badge` and save it.

The file gets the `.vectorcraft` extension, VectorCraft’s native format, which keeps everything editable. The document tab shows its name. **File → Save As…** can also write the document as SVG or PDF; [Open and save files](https://craft.wiki/apps/vectorcraft/open-and-save-files/) lists the formats.

VectorCraft keeps recovery copies of unsaved work in the background. If it closes unexpectedly, it offers them back the next time it starts. See [Troubleshooting](https://craft.wiki/apps/vectorcraft/troubleshooting/#vectorcraft-closed-and-i-lost-my-work).

## 10. Export a PNG

1. Choose **File → Export → Export As…**.

2. Set **Format** to PNG and turn on **Use Artboards** with **All** selected. Without Use Artboards, the export covers the bounds of the visible art instead of the artboard.

3. Press **Export…**, choose a folder and a file name, and save.

4. In **PNG Options**, check the settings and press **Export**.

| PNG option | Default | What it sets |
| --- | --- | --- |
| **Resolution** | Screen (72 ppi) | The pixel size. |
| **Background Color** | Transparent | Transparent, White, Black or Other. |
| **Anti-aliasing** | Art Optimized | None, Art Optimized or Type Optimized. |
| **Interlaced** | Off | Writes an interlaced PNG. |

At 72 ppi, one pixel covers one point, so the badge exports at 1080 × 1080 px. **Resolution** also offers Medium (150 ppi), High (300 ppi) and Other. **Background Color** starts as White when the document’s Background Contents is White.

> **Tip:** **File → Export → Export As PNG…** skips the Export As dialog: it asks for a file name, then opens **PNG Options** for the artboard you are working on. For several sizes or formats at once, or one file per artboard, use **File → Export → Export for Screens…**.

## 11. Export an SVG

1. Choose **File → Export → Export As SVG…**.

2. **SVG Options** opens. Check the settings and press **OK**.

3. Choose a folder and a file name, and save.

The SVG file opens in web browsers and other drawing programs. [Export for screens and the web](https://craft.wiki/apps/vectorcraft/export-for-screens-and-the-web/) covers the SVG options and Export for Screens.

> **Caution:** **File → Close** (**Ctrl+W**, or **Cmd+W** on macOS) asks whether to save a document with unsaved changes. Choose to save it if you want to keep your latest edits.

## Find any command

You can search for commands and tools by name.

1. Choose **Help → Search Commands…** (**Ctrl+Shift+/**, or **Cmd+Shift+/** on macOS), or click the search button (the magnifying glass) at the right end of the menu bar.

2. Type part of a command or tool name, for example `zoom`. The list shows up to 14 matches, each command with its menu path and its shortcut.

3. Press the Up and Down arrow keys to highlight a result, then press Enter to run it. You can also click a result.

When the active tool has no hints of its own, the hint line shows the shortcut that opens the search box. [Automate VectorCraft](https://craft.wiki/apps/vectorcraft/automate-vectorcraft/) covers the search box, keyboard shortcuts, actions and the command line.

## Shortcuts to learn first

| Action | Windows and Linux | macOS |
| --- | --- | --- |
| **Selection Tool** | V | V |
| **Direct Selection Tool** (edit single points) | A | A |
| **Rectangle Tool** | M | M |
| **Pen Tool** | P | P |
| **Type Tool** | T | T |
| **Hand Tool** (or hold Space) | H | H |
| **Zoom Tool** | Z | Z |
| **New…** | Ctrl+N | Cmd+N |
| **Place** | Ctrl+Shift+P | Cmd+Shift+P |
| **Save** | Ctrl+S | Cmd+S |
| **Undo** (Redo adds Shift) | Ctrl+Z | Cmd+Z |
| **Group** | Ctrl+G | Cmd+G |
| **Fit Artboard in Window** | Ctrl+0 | Cmd+0 |
| **Search Commands** | Ctrl+Shift+/ | Cmd+Shift+/ |

**Edit → Keyboard Shortcuts…** changes them.

## Next steps

The following screenshot shows four artboards made with tools that the guides cover: Pathfinder, Gradient Mesh, Repeat and Envelope Distort.

Each step of this guide has a guide of its own:

| Step | Guide |
| --- | --- |
| 1. Install VectorCraft | [Install and update](https://craft.wiki/apps/vectorcraft/install-update/) |
| 2. Tour the window | [Customize the workspace](https://craft.wiki/apps/vectorcraft/customize-the-workspace/) |
| 3. Create a document | [Set up a document and artboards](https://craft.wiki/apps/vectorcraft/set-up-documents-and-artboards/) |
| 4. Make the background | [Fill, stroke and color](https://craft.wiki/apps/vectorcraft/fill-stroke-and-color/) and [Open and save files](https://craft.wiki/apps/vectorcraft/open-and-save-files/#place-a-file-instead-of-opening-it) |
| 5. Draw shapes and a path | [Draw and transform shapes](https://craft.wiki/apps/vectorcraft/draw-and-transform-shapes/) and [Draw and edit paths](https://craft.wiki/apps/vectorcraft/draw-and-edit-paths/) |
| 6. Color the shapes | [Fill, stroke and color](https://craft.wiki/apps/vectorcraft/fill-stroke-and-color/) |
| 7. Add a line of type | [Add and style type](https://craft.wiki/apps/vectorcraft/add-and-style-type/) |
| 8. Arrange and group | [Arrange, group and align](https://craft.wiki/apps/vectorcraft/arrange-group-and-align/) |
| 9. Save a VectorCraft file | [Open and save files](https://craft.wiki/apps/vectorcraft/open-and-save-files/) |
| 10. Export a PNG and 11. Export an SVG | [Export for screens and the web](https://craft.wiki/apps/vectorcraft/export-for-screens-and-the-web/) |
| Find any command | [Automate VectorCraft](https://craft.wiki/apps/vectorcraft/automate-vectorcraft/) |

[Workflows](https://craft.wiki/apps/vectorcraft/workflows/) lists every task guide, and [Troubleshooting](https://craft.wiki/apps/vectorcraft/troubleshooting/) covers what to do if the window does not open or something looks wrong.
