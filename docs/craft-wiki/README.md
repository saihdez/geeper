# Craft Wiki dentro de Geeper

Copia en Markdown de https://craft.wiki (bajada el 2026-12-16 con `pnpm craft-wiki`). Es la guía oficial de cada app Craft:
qué hace, cómo se instala, cómo se usa paso a paso, sus atajos, qué puede hacer una IA con ella y cómo resolver
problemas. Texto de Craft Wiki bajo CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/); los nombres, logos e íconos de ArtCraft no entran en esa licencia.

**Cómo usarla (agentes):** para elegir el programa, mira la tabla; para hacer algo con uno, abre su
`overview.md` y después `workflows*.md` (y `ai-agents.md` o `automation.md` si lo vas a manejar por herramientas).
En Geeper cada app se abre desde Media (`src/lib/craft-web.ts`); el asistente de la app lee `src/lib/craft-wiki-indice.json`.

| App | Categoría | Para qué | Páginas |
|---|---|---|---|
| [Connect an AI assistant](connect-ai/overview.md) | Guides | Most Craft apps can be used by an AI assistant as well as by you. | 10 |
| [ArtCraft Studio](artcraft-studio/overview.md) | AI and generative media | ArtCraft Studio is a desktop app for making images, video, audio and 3D with AI models. | 5 |
| [PhotoCraft](photocraft/overview.md) | Graphics and design | Image editor | 8 |
| [VectorCraft](vectorcraft/overview.md) | Graphics and design | Vector illustration | 137 |
| [LightCraft](lightcraft/overview.md) | Graphics and design | Photo library & raw developer | 7 |
| [DesignCraft](designcraft/overview.md) | Graphics and design | Page layout & publishing | 7 |
| [FigCraft](figcraft/overview.md) | Graphics and design | Interface design | 7 |
| [TextureCraft](texturecraft/overview.md) | Graphics and design | 3D texture painting | 6 |
| [MaterialCraft](materialcraft/overview.md) | Graphics and design | Procedural materials | 5 |
| [StencilCraft](stencilcraft/overview.md) | Graphics and design | Vinyl, stencil & laser cut studio | 6 |
| [FontCraft](fontcraft/overview.md) | Graphics and design | Organize, preview & activate fonts | 5 |
| [FilmCraft](filmcraft/overview.md) | Video and effects | Video editor | 6 |
| [EffectCraft](effectcraft/overview.md) | Video and effects | Motion graphics & VFX | 7 |
| [AniCraft](anicraft/overview.md) | Video and effects | 2D vector animation | 16 |
| [SoundCraft](soundcraft/overview.md) | Audio | Digital audio workstation | 6 |
| [LoopCraft](loopcraft/overview.md) | Audio | Pattern-based music workstation | 5 |
| [CADCraft](cadcraft/overview.md) | CAD and drafting | Computer-aided design & drafting | 7 |
| [WordCraft](wordcraft/overview.md) | Office | Word processing | 12 |
| [GridCraft](gridcraft/overview.md) | Office | Spreadsheets & data analysis | 6 |
| [DeckCraft](deckcraft/overview.md) | Office | Presentations & slide shows | 7 |
| [PdfCraft](pdfcraft/overview.md) | Office | PDF workbench | 8 |
| [Craft Anything](craft-anything/overview.md) | Developer tools | Software exploration & creation | 5 |
| [SolidCraft](solidcraft/overview.md) (de terceros) | Third-party | Independent parametric 3D CAD | 5 |
| [MailCraft](mailcraft/overview.md) (de terceros) | Third-party | Mail, calendar, contacts & tasks | 8 |

## Connect an AI assistant

- [Connect an AI assistant](connect-ai/overview.md): Most Craft apps can be used by an AI assistant as well as by you.
- [Step 1: Find your app's command](connect-ai/find-your-app.md): Your assistant needs two things from you: the command, which is where the app’s helper program is, and its arguments, the extra words that come after it.
- [Step 2: Claude desktop app](connect-ai/claude-desktop.md): The Claude desktop app runs on Windows and macOS.
- [Step 2: Claude Code](connect-ai/claude-code.md): Claude Code is Claude in a terminal.
- [Step 2: Codex and the ChatGPT desktop app](connect-ai/codex-chatgpt.md): The Codex command-line tool, the Codex extension for code editors and the ChatGPT desktop app share one list of MCP servers.
- [Step 2: Cursor](connect-ai/cursor.md): Cursor keeps its MCP servers in a file called mcp.json.
- [Step 2: VS Code with GitHub Copilot](connect-ai/vs-code.md): VS Code can add an MCP server for you through a short series of questions.
- [Step 2: Other assistants](connect-ai/other-assistants.md): Any assistant that supports local MCP servers, ones that run on your computer, can use a Craft app.
- [Step 3: Try it out](connect-ai/try-it-out.md)
- [Troubleshooting](connect-ai/troubleshooting.md): Work through these in order.

## ArtCraft Studio

- [ArtCraft Studio](artcraft-studio/overview.md): ArtCraft Studio is a desktop app for making images, video, audio and 3D with AI models.
- [Getting started](artcraft-studio/getting-started.md)
- [Install and update](artcraft-studio/install-update.md): The easiest way to get ArtCraft Studio is from the ArtCraft website, which has the stable releases for Windows and macOS.
- [Workflows](artcraft-studio/workflows.md): Every tool starts from Home.
- [Troubleshooting](artcraft-studio/troubleshooting.md)

## PhotoCraft

- [PhotoCraft](photocraft/overview.md): PhotoCraft is an image editor for photos and artwork.
- [Getting started](photocraft/getting-started.md)
- [Install and update](photocraft/install-update.md)
- [Workflows](photocraft/workflows.md): PhotoCraft’s menus are File, Edit, Image, Layer, Type, Select, Filter, View, Window and Help.
- [File formats](photocraft/file-formats.md): PhotoCraft opens files with File › Open… and saves them with File › Save As….
- [Automation and AI agents](photocraft/automation.md): Every menu item, tool and dialog in PhotoCraft runs a command.
- [Variables, data sets and preflight](photocraft/variables-and-data-sets.md): Variables and data sets let you turn one layered PhotoCraft document into many variations—such as localized banners, product cards, or social graphics—by binding layer visibility, text, and images to named slots and driving them from a tab…
- [Troubleshooting](photocraft/troubleshooting.md)

## VectorCraft

- [VectorCraft](vectorcraft/overview.md): VectorCraft is a vector illustration app.
- [Getting started](vectorcraft/getting-started.md): This guide takes you through a first project in about 15 minutes.
- [Install and update](vectorcraft/install-update.md): This page shows how to install VectorCraft on each system, what opens the first time you start it, how to check your version and update, which options VectorCraft takes when you start it from a terminal, where it keeps its settings, and ho…
- [Workflows](vectorcraft/workflows.md): In VectorCraft, every shape, line and letter is a path: an outline that stays sharp at any size.
- [Documents and artboards](vectorcraft/workflows--documents.md): Start a document at the size you need, then add and manage its artboards, rulers, grids and guides.
- [Set up a document and artboards](vectorcraft/set-up-documents-and-artboards.md): This page shows how to start a new document from a preset or your own size, then add, name and arrange its artboards.
- [Start documents from a template](vectorcraft/start-from-a-template.md): This page shows how to save a document as a template, start new documents from it, change it, and choose where templates are kept.
- [Add and style type](vectorcraft/add-and-style-type.md): This guide shows how to add the three kinds of type in VectorCraft, flow one story through several frames, and set the font, size, spacing and alignment of the text.
- [Add shadows, glows and scribbles](vectorcraft/add-shadows-glows-and-scribbles.md): This guide covers the Effect → Stylize effects listed under Vector Effects in the Effect menu: Feather, Round Corners, Inner Glow, Outer Glow and Scribble, with a short note on Drop Shadow, and the Effect → Rasterize… effect.
- [Adjust the colors of artwork](vectorcraft/adjust-artwork-colors.md): This guide covers the commands in Edit → Edit Colors that change every color of the selected art in one step: Adjust Color Balance…, Saturate…, the three Convert commands, Invert Colors and the three Blend commands.
- [Adjust colors with effects](vectorcraft/adjust-colors-with-effects.md): This guide covers the live color effects in VectorCraft: the six effects under Effect → Color Adjustments and the five under Effect → Color Effects.
- [Adjust the colors of an image](vectorcraft/adjust-image-colors.md): This guide covers changing the colors of images in a document: colorizing a grayscale or black-and-white image with its fill color, adjusting an image with live Color Adjustments and Color Effects, editing or removing those adjustments in…
- [AI agents](vectorcraft/ai-agents.md): VectorCraft comes with a Model Context Protocol (MCP) server, so an AI assistant such as Claude Code can draw, edit, inspect and export VectorCraft documents.
- [Align anchor points and guides](vectorcraft/align-anchor-points-and-guides.md): This page shows how the Align panel and Object → Align work on anchor points and ruler guides instead of whole objects.
- [Apply effects and appearance](vectorcraft/apply-effects-and-appearance.md): An object in VectorCraft can have more than one fill and stroke, and live effects such as shadows, rounded corners and warps.
- [Arrange, group and align](vectorcraft/arrange-group-and-align.md): This guide shows how to change which of several overlapping objects sits in front, group objects so that they move together, and lock or hide the objects you are not working on.
- [Automate VectorCraft](vectorcraft/automate-vectorcraft.md): This guide shows you how to find any command by typing part of its name, give tools, commands and panels your own keyboard shortcuts, record a series of steps as an action and play it on one document or on a whole folder of files, and chec…
- [Back up and move your settings](vectorcraft/back-up-and-move-your-settings.md): This guide shows you what each way of saving VectorCraft’s settings keeps, how to restore it on the same or another computer, and how to go back to the default settings.
- [Use the built-in plug-ins](vectorcraft/built-in-plug-ins.md): VectorCraft comes with twelve plug-ins that add tools, panels and commands.
- [Change paths with effects](vectorcraft/change-paths-with-effects.md): This guide covers the effects in VectorCraft that change the path an object draws with: Effect → Path, Effect → Path Effects, Effect → Convert to Shape, Effect → Pathfinder and Effect → Crop Marks.
- [Change the look and language of VectorCraft](vectorcraft/change-the-look-and-language.md): This guide covers the settings on the User Interface page of Preferences: the brightness and colors of the interface, the canvas color, the interface size, document tabs, tool group labels, iconic panels, the title bar and the interface la…
- [Check image resolution and color mode](vectorcraft/check-image-resolution-and-color.md): This guide shows how to check the images in a document before you print or export it: reading each image’s PPI, effective PPI and color space in Link Info, listing every image with Document Info, selecting images by color kind, and fixing…
- [Check spelling](vectorcraft/check-spelling.md): Auto Spell Check marks the words in your type that are not in VectorCraft’s dictionaries, and the context menu replaces each marked word with a suggestion or adds it to your custom dictionary.
- [Choose fonts](vectorcraft/choose-fonts.md): This guide shows how to pick a font family and style for your type from the font menu, narrow the list with search and filters, keep favorite and recent fonts at hand, and set the axes of a variable font.
- [Change case and clean up text](vectorcraft/clean-up-text.md): This guide shows how to change the case of type, replace typewriter punctuation with typographer’s punctuation, paste text without its formatting, add special characters and placeholder text, and see the spaces and paragraph ends in your t…
- [Combine and cut shapes](vectorcraft/combine-and-cut-shapes.md): This page shows how to make new shapes from shapes that overlap.
- [Command reference](vectorcraft/command-reference.md): This page explains how VectorCraft 0.24.1 names its commands and lists the 76 namespaces that hold the 1,430 built-in commands, with an example from each and the guide that covers it.
- [Convert files from the command line](vectorcraft/convert-files-from-the-command-line.md): This guide shows you how to convert files with vectorcraft-cli convert, which opens a file and writes it in another format without opening a VectorCraft window.
- [Copy and paste between apps](vectorcraft/copy-and-paste-between-apps.md): This page shows how to move art, pictures, text and spreadsheet tables between VectorCraft and other apps with the system clipboard, and which paste command to choose.
- [Customize keyboard shortcuts](vectorcraft/customize-keyboard-shortcuts.md): This guide shows you how to change the keyboard shortcuts of tools, menu commands, panels and plug-in commands in the Keyboard Shortcuts dialog, how to resolve a conflict, and how to save, load and import shortcut sets.
- [Customize the workspace](vectorcraft/customize-the-workspace.md): This guide covers how to set up the VectorCraft window: workspaces, panels, bars and toolbars, the Help Bar, holding a tool’s key to use the tool for a moment, the edges and widgets drawn over the artwork, document windows, saved views, th…
- [Cut, join and refine paths](vectorcraft/cut-join-and-refine-paths.md): This guide covers the tools that cut and join paths beyond the Pen, Scissors and Knife: the Eraser, the Join tool, Mirror & Cut, Line Cut, Rectangle Cut and the Shaper tool.
- [Distort with the Free Transform tool](vectorcraft/distort-with-the-free-transform-tool.md): This guide covers the Free Transform tool: its floating widget, its three modes (Free Transform, Perspective Distort and Free Distort), the Constrain button, the modifier keys that distort without changing mode, and how to cancel or undo a…
- [Draw and edit paths](vectorcraft/draw-and-edit-paths.md): On this page you draw paths with the Pen, Curvature and Pencil tools and then change their shape.
- [Draw and transform shapes](vectorcraft/draw-and-transform-shapes.md): This guide covers the shape, line, arc, spiral, grid and flare tools, live corners and live shapes, selecting, copying and pasting, and moving, rotating, reflecting, scaling and shearing objects with the tools, the Transform panel and the…
- [Draw behind and inside objects](vectorcraft/draw-behind-and-inside.md): This guide covers the three drawing modes, which set where new and pasted art goes: on top with Draw Normal, behind the selected object with Draw Behind, or clipped inside a shape or type object with Draw Inside.
- [Draw in perspective](vectorcraft/draw-in-perspective.md): This guide covers the perspective grid: the View → Perspective Grid commands, the Perspective Grid tool that adjusts the grid, drawing on the grid’s planes, the Perspective Selection tool that moves art along them, the Object → Perspective…
- [Draw on the grid](vectorcraft/draw-on-the-grid.md): This page explains how to turn on the document grid, set its spacing and look, and snap the art you draw, move and resize to it, and how the grid differs from the pixel grid and the transparency grid.
- [Drag files into VectorCraft](vectorcraft/drop-files-into-vectorcraft.md): You can drag files from your file manager and drop them on the VectorCraft window: a drawing opens in a tab of its own, a picture or a text file is placed in the open document, and plug-ins, presets, libraries and shortcut sets are handled…
- [Edit in isolation mode](vectorcraft/edit-in-isolation-mode.md): This page shows how to isolate a group, a single object, a layer or a sublayer so that you can edit it while the rest of the artwork is dimmed and cannot be selected.
- [Expand objects into paths](vectorcraft/expand-objects-into-paths.md): This guide covers Object → Expand…, Object → Expand Appearance for art with effects, and the expand commands of other kinds of live objects.
- [Export 3D objects as mesh files](vectorcraft/export-3d-objects.md): This page shows how to export objects that have a 3D effect as mesh files for 3D apps and viewers, from the Asset Export panel.
- [Export for screens and the web](vectorcraft/export-for-screens-and-the-web.md): This page shows how to export every artboard of a document at several scales and formats at once, how to collect pieces of art as assets and export them on their own, and how to write single SVG and PNG files.
- [File and Edit menus](vectorcraft/file-and-edit-menus.md): This page lists every item of the File and Edit menus, in menu order, with what it does, its default shortcut and the guide that covers it.
- [Fill, stroke and color](vectorcraft/fill-stroke-and-color.md): On this page you paint the inside and the outline of your art, save the colors you use as swatches, and change how strokes look.
- [Find and replace fonts](vectorcraft/find-and-replace-fonts.md): This guide shows how to use Type → Find Font… to see every font in a document, select the type set in one font, and change that font to another one, including a font that is not installed, and how to select type by its font from the Select…
- [Find your place with the Navigator panel](vectorcraft/find-your-place-with-the-navigator.md): The Navigator panel shows a thumbnail of the whole document with a box around the part the canvas shows.
- [Follow and cancel long exports](vectorcraft/follow-and-cancel-exports.md): This page shows how to follow an export while VectorCraft writes its files, how to cancel it, and how to keep working while it runs.
- [Glossary](vectorcraft/glossary.md): This page defines the terms the VectorCraft guides use, in alphabetical order, and links each term to the guide that teaches it.
- [Install and manage plug-ins](vectorcraft/install-and-manage-plug-ins.md): This guide shows you how to install plug-ins from .wasm files, use the filters, effects, exporters and importers they add, remove a plug-in or clear its cache, and start VectorCraft without plug-ins in Safe Mode.
- [Keyboard shortcuts](vectorcraft/keyboard-shortcuts.md): This page lists every keyboard shortcut VectorCraft has by default, for Windows and Linux and for macOS.
- [Lay out pages with guides](vectorcraft/lay-out-pages-with-guides.md): This page shows how to build margin, column and row guides for a page layout, place single guides at exact positions, keep guides on their own layer, change how they look, and turn them back into paths or delete them.
- [Make 3D artwork](vectorcraft/make-3d-artwork.md): This guide shows how to turn flat shapes, groups and type into 3D objects with the 3D and Materials panel and the Effect → 3D and Materials commands, how to light them, and how to change or remove the effect later.
- [Make graphs and data-driven art](vectorcraft/make-graphs-and-data-driven-art.md): This guide shows how to draw a graph from a table of numbers, change its type and options, and draw its columns and markers with your own art.
- [Make lists and fit type to its frame](vectorcraft/make-lists-and-fit-type.md): This guide shows how to turn paragraphs into bulleted and numbered lists, and how to make type fill the width of its frame.
- [Make patterns, blends and repeats](vectorcraft/make-patterns-blends-and-repeats.md): This guide shows how to make a pattern swatch and edit its tile, repeat artwork radially, in a grid or as a mirror, weave objects with Intertwine, attach objects to a path, and blend one shape into another with the Blend tool.
- [Manage artboards](vectorcraft/manage-artboards.md): This page shows how to manage artboards with the Artboard tool’s canvas menu: copy and paste them, rename and lock them, delete the empty ones, switch their orientation, change how the canvas looks around them, and paste the same art onto…
- [Manage color and proof for print](vectorcraft/manage-color-and-proof.md): This guide covers the steps that prepare artwork for a printer: the color settings and profiles, soft proofing on screen, overprinting, the ink plates, spot colors, transparency flattening and trim marks.
- [Manage graphic styles](vectorcraft/manage-graphic-styles.md): This guide covers the Graphic Styles panel beyond applying a style: naming and renaming styles, changing a style so that every object that uses it updates, duplicating, merging and deleting styles, unlinking objects, the panel’s views, and…
- [Create and share PDF presets](vectorcraft/manage-pdf-presets.md): This page covers Edit → PDF Presets…: reading the built-in presets, making and editing your own presets, saving a preset from the Save PDF dialog, and moving presets between computers.
- [Mask artwork](vectorcraft/mask-artwork.md): This guide covers the two kinds of mask in VectorCraft, clipping masks and opacity masks.
- [Measure and dimension](vectorcraft/measure-and-dimension.md): This guide covers measuring artwork and adding dimensions to technical drawings: the Measure tool, the Info panel, the Dimension tool and its options, the Measure & Inspect tool and Anchor Inspector panel from the Path Precision Tools plug…
- [Object menu](vectorcraft/object-menu.md): This page lists every item of the Object menu and its submenus, in menu order, with what it does, its default shortcut and the guide that covers it.
- [Open and place DXF drawings](vectorcraft/open-and-place-dxf-drawings.md): This guide covers the DXF Import Options and Place DXF dialogs, which VectorCraft shows when you open or place an ASCII DXF drawing, and what the drawing becomes in the document.
- [Open and save files](vectorcraft/open-and-save-files.md): This guide covers the File menu commands that move work in and out of VectorCraft: saving in the VectorCraft format, choosing a format for sharing, saving a picture for office documents, adding file information, opening files made in other…
- [Open and place PDF and .ai pages](vectorcraft/open-pdf-and-ai-pages.md): This guide covers the Import PDF and Place PDF dialogs, which VectorCraft shows when you open or place a PDF, .ai or .ait file that has several pages or a password, and what each page becomes in the document.
- [Organize swatches and color groups](vectorcraft/organize-swatches-and-color-groups.md): This guide covers the Swatches panel after you have saved a few swatches: finding them, grouping them, editing and cleaning them up, and deciding what happens when pasted art brings swatches of its own.
- [Organize with layers and symbols](vectorcraft/organize-with-layers-and-symbols.md): This guide shows how to sort a drawing into layers and sublayers, find a layer or object, hide and lock them while you work, and draw over a placed sketch on a template layer.
- [Package a document with its links and fonts](vectorcraft/package-a-document.md): File → Package… copies a saved document into a folder of its own, together with the images it links to, the fonts its type uses and a text report, so you can hand the whole job to someone else or open it on another computer.
- [Paint with brushes and variable widths](vectorcraft/paint-with-brushes.md): This guide covers the Brushes panel and its five kinds of brushes, the Paintbrush and Blob Brush tools, brush libraries, and the Width tool, which makes a stroke wider or narrower at the points you choose.
- [Paint with freeform gradients](vectorcraft/paint-with-freeform-gradients.md): This guide covers freeform gradients: you place color points anywhere inside a shape, or join them with smooth lines, and VectorCraft blends the colors between them.
- [Panels](vectorcraft/panels.md): This page lists every panel, library and bar that the Window menu opens, with what each one does, its default shortcut and the guide that covers it.
- [Pick and sample colors](vectorcraft/pick-and-sample-colors.md): This guide covers the Color Picker, the Color panel menu’s Invert, Complement and Copy Color Value (Hex) commands, Sample Color from Screen, and the Eyedropper Options dialog.
- [Place documents and PDF pages](vectorcraft/place-linked-documents.md): This guide shows how to place another VectorCraft document, or a page of a PDF or .ai file, as one linked, locked object, how to pick the page and the box it is cropped to, how to edit the original in its own tab, and how to update, relink…
- [Place text from text and word processor files](vectorcraft/place-text-from-documents.md): This guide covers placing the text of a plain text file (.txt), an RTF file (.rtf) or a word processor document (.docx or .doc) as area type with File → Place…, and fitting the placed text to its frame.
- [Place text from other files](vectorcraft/place-text-from-files.md): This guide shows how to bring the text of a plain text file, a Rich Text file or a Word document into a VectorCraft document as area type, and how to write a document’s text back out to a text file.
- [Preferences](vectorcraft/preferences.md): This page lists every setting in the Preferences dialog, page by page, with its default and its range or choices.
- [Prepare artwork for CMYK printing](vectorcraft/prepare-artwork-for-cmyk-print.md): This page takes artwork drawn in RGB through the checks and conversions it needs, in order, before it goes to a printing press that uses cyan, magenta, yellow and black (CMYK) inks.
- [Present artwork and use screen modes](vectorcraft/present-and-use-screen-modes.md): This page shows how to change the screen mode to give the artwork more room, and how to show your artboards full screen, one at a time, in Presentation Mode.
- [Print color separations](vectorcraft/print-color-separations.md): This guide covers printing color separations, where VectorCraft prints one gray page for each ink: cyan, magenta, yellow, black and each spot color.
- [Print a large poster](vectorcraft/print-tiling.md): Tiled printing spreads a drawing that is bigger than your paper across several sheets of A4, Letter or any other size.
- [Print your artwork](vectorcraft/print-your-artwork.md): This guide covers the Print dialog.
- [Move, copy and merge layers](vectorcraft/rearrange-and-merge-layers.md): This page shows how to change the structure of a document in the Layers panel: you add layers in a chosen place, move and copy rows, and combine or split layers with the commands in the panel menu.
- [Recolor artwork](vectorcraft/recolor-artwork.md): This guide covers the Recolor Artwork dialog, which lists the colors of the selected art and replaces each one with a new color while a live preview shows the result.
- [Reshape with the warp tools](vectorcraft/reshape-with-warp-tools.md): This guide covers the seven brush tools that reshape paths as you drag over them, the Reshape tool, the Puppet Warp tool, and the Object → Envelope Distort commands, which bend artwork and type into a warp, a mesh or the shape of another p…
- [Right-click menus](vectorcraft/right-click-menus.md): This page lists what the canvas menu offers when you right-click, case by case, and where each item sits in the menu bar.
- [Rotate, reflect, scale and shear objects](vectorcraft/rotate-reflect-scale-and-shear-objects.md): This guide shows how to rotate, reflect, scale and shear objects with the four transform tools and the Object → Transform dialogs: setting the reference point, rotating about a corner, making a mirrored copy, scaling by an exact amount, sh…
- [Rotate the view](vectorcraft/rotate-the-view.md): Rotating the view turns the canvas on screen.
- [Run scripts](vectorcraft/run-scripts.md): This guide shows you how to run JavaScript files (.js and .jsx) from File → Scripts, answer and stop them, and read what they print in the Script Console.
- [Save and recall views](vectorcraft/save-and-recall-views.md): A saved view stores the position, zoom and rotation of the canvas under a name in the document, so you can return to that part of the artwork from the View menu.
- [Save and reuse gradients](vectorcraft/save-and-reuse-gradients.md): This guide covers reusing gradients in the Gradient panel: you apply presets, save your own, keep gradients as swatches, and adjust the stops and midpoints of a gradient.
- [Save for older versions and other apps](vectorcraft/save-for-older-versions-and-other-apps.md): This page covers the options VectorCraft asks for when you save a VectorCraft, .ai, EPS or template file, including files that older releases and other apps can open.
- [Save PDF files for print and sharing](vectorcraft/save-pdf-files.md): This page covers File → Save as PDF… and every section of the Save PDF dialog: the presets, the PDF/X and PDF/A standards, the options in each section, the Summary, and saving your settings as a preset.
- [Select and move objects](vectorcraft/select-and-move-objects.md): This guide covers how the Selection tool selects objects and how to move them: clicks and marquees, the bounding box, dragging with snapping and distance guides, nudging with the arrow keys, the Move dialog, and evenly spaced copies with T…
- [Select artwork](vectorcraft/select-artwork.md): This guide covers the ways to select artwork beyond a click or a marquee with the Selection tool: the Group Selection, Lasso, Magic Wand and Enclosing Lasso tools, the commands in the Select menu, Global Edit, saved selections and the Sele…
- [Set Japanese type](vectorcraft/set-japanese-type.md): This guide shows how to set Japanese type with the East Asian options of the Paragraph and Character panels: line-break rules, punctuation spacing, hanging punctuation, the leading model, character alignment and proportional metrics.
- [Set path direction and fill rule](vectorcraft/set-path-direction-and-fill-rule.md): This page explains how VectorCraft decides which areas of a compound path or a self-crossing path are filled, and how you change that with the fill rule and the path direction in the Attributes panel.
- [Set right-to-left and Indic type](vectorcraft/set-right-to-left-and-indic-type.md): This guide shows how to set Arabic, Hebrew and Indic type with the Indic options of the Paragraph and Character panels: the direction of paragraphs and characters, the numerals that digits are drawn in, and kashidas in justified Arabic tex…
- [Set type in other languages](vectorcraft/set-type-for-other-languages.md): This guide shows how to set the language of type, turn on the East Asian type options, build composite fonts for Japanese text, and type a character by its code on Windows.
- [Set up artboards for video](vectorcraft/set-up-artboards-for-video.md): This page shows how to start a document at a video frame size, show the safe areas and center marks on its artboards, measure the artboard in video pixels, and export the frame for a video editor.
- [Save, load and share action sets](vectorcraft/share-action-sets.md): This guide shows you how to use the actions that come with VectorCraft, save an action set to a file, load a set from a file, write a set file by hand, and play an action’s steps without the Actions panel.
- [Sketch and ink a drawing](vectorcraft/sketch-and-ink-a-drawing.md): This guide shows how to turn a scanned or photographed sketch into finished line art: you place the sketch on a template layer, rough in the lines with the Pencil, ink them with the Paintbrush or the Blob Brush, clean them up, and reduce t…
- [Slice artwork for the web](vectorcraft/slice-artwork-for-the-web.md): This page shows how to cut a design into slices, set the name, link and alt text of each slice, save the slices as web images with an HTML page that places them, and use Export Selection…, the CSS Properties panel and the SVG Interactivity…
- [Snap and align with Smart Guides](vectorcraft/snap-with-smart-guides.md): This page shows how to use Smart Guides, the temporary guides that appear while you move, draw and transform art, to line objects up, space them evenly, check distances and draw at set angles.
- [Split and join type objects](vectorcraft/split-and-join-type.md): This guide shows how to cut type objects into smaller ones, put pieces of point type back together, and tidy type with the type commands under Object → Plug-ins → Artwork Cleanup.
- [Style strokes with dashes, arrowheads and profiles](vectorcraft/style-strokes.md): This guide covers the Stroke panel: you set a stroke’s weight, caps and corners, draw dashed lines, add arrowheads, and change the stroke’s width along the path with width profiles.
- [Switch between Outline, Preview and Pixel Preview](vectorcraft/switch-outline-and-preview-modes.md): This page shows how to change the way the canvas draws your artwork: in full color (Preview), as outlines for the whole view or for single layers, or as the pixels it turns into.
- [Tools reference](vectorcraft/tools-reference.md): This page lists every tool in VectorCraft 0.24.1: the 92 tools of the Tools panel and the 11 tools that come with the built-in plug-ins.
- [Trace an image](vectorcraft/trace-an-image.md): This guide shows how to place a raster image, such as a scan, a sketch or a flat-color logo, and trace it into paths you can edit.
- [Transform strokes, corners and patterns](vectorcraft/transform-strokes-corners-and-patterns.md): This guide covers the settings that decide what changes with an object when you transform it: Scale Strokes & Effects, Scale Corners, Transform Pattern Tiles, the Transform Objects and Transform Patterns checkboxes in the transform dialogs…
- [Trap colors where inks meet](vectorcraft/trap-colors-between-inks.md): This page shows how to add traps where two solid colors meet, set the trap options, keep traps live as an effect and check them before the job goes to a print shop.
- [Troubleshooting](vectorcraft/troubleshooting.md): This page lists common problems with VectorCraft and how to fix them.
- [Type, Select and Effect menus](vectorcraft/type-select-and-effect-menus.md): This page lists every item of the Type and Select menus, in menu order, with what it does, its default shortcut and the guide that covers it.
- [Use swatch libraries](vectorcraft/use-swatch-libraries.md): This guide covers swatch libraries: read-only sets of colors, gradients and patterns that you open in a panel and copy into a document.
- [View, Window and Help menus](vectorcraft/view-window-and-help-menus.md): This page lists every item of the View and Help menus, in menu order, with what it does, its default shortcut and the guide that covers it.
- [Warp and distort with effects](vectorcraft/warp-and-distort-with-effects.md): This guide covers the Effect → Warp styles and every effect in Effect → Distort & Transform.
- [Work in several windows](vectorcraft/work-in-several-windows.md): This page shows how to move between open documents, open more than one view of the same document, and arrange documents and views as tiles or floating windows.
- [Work on a touch screen](vectorcraft/work-on-a-touch-screen.md): This guide covers working on a touch screen or a tablet: the Touch workspace, the finger gestures on the canvas, and drawing with a pen.
- [Work with placed images](vectorcraft/work-with-placed-images.md): This guide covers the images in a document after you place them: the Links panel, relinking and embedding, missing links when a document opens, editing an image in its own app, cropping and masking, rasterizing, and turning an image into t…
- [Work with styles and long text](vectorcraft/work-with-styles-and-long-text.md): This guide covers the tools for menus, brochures and other documents with a lot of text: paragraph and character styles, OpenType features and glyphs, tab stops, text wrap, find and replace, special spaces and breaks, vertical type, hyphen…
- [Automate](vectorcraft/workflows--automate.md): Run commands by name, record actions, run scripts and drive VectorCraft from the command line or an MCP client.
- [Color and paint](vectorcraft/workflows--color.md): Paint fills and strokes with colors, swatches and gradients, and apply brushes to paths.
- [Customize and extend](vectorcraft/workflows--customize.md): Set up workspaces, panels and toolbars, and add features with plug-ins.
- [Draw and edit](vectorcraft/workflows--draw.md): Draw and reshape paths with the pen, pencil and warp tools, and use the perspective grid and dimensions as drawing aids.
- [Effects and appearance](vectorcraft/workflows--effects.md): Stack effects and appearance attributes, add 3D, patterns and blends, and work with transparency, masks and graphic styles.
- [Export](vectorcraft/workflows--export.md): Export artboards, assets and slices for screens and the web.
- [Files and formats](vectorcraft/workflows--files.md): Open and save documents, choose a file format, and copy art between VectorCraft and other apps.
- [Images and data](vectorcraft/workflows--images.md): Place, trace and crop raster images, and turn data into graphs and data-driven designs.
- [Organize](vectorcraft/workflows--organize.md): Arrange, group and align objects, combine shapes, and keep artwork in layers and symbols.
- [Print and color management](vectorcraft/workflows--print.md): Print your artwork, choose color settings and proof colors before a print job.
- [Reference](vectorcraft/workflows--reference.md): Look up keyboard shortcuts, panels and preferences, and find fixes for common problems.
- [Select and transform](vectorcraft/workflows--select.md): Select the objects, paths and points you want to change, then move, rotate, scale, reflect and shear them.
- [Type](vectorcraft/workflows--type.md): Add and style type, lay out long text, set type in other languages and check its spelling.
- [View and navigate](vectorcraft/workflows--view.md): Zoom, scroll and rotate the view, and choose how VectorCraft shows your documents and windows.
- [Write a script](vectorcraft/write-a-script.md): This guide shows you how to write a JavaScript file (.js or .jsx) that runs VectorCraft’s commands on the open documents, and how to run it from the app, from vectorcraft-cli or from a Model Context Protocol (MCP) client.
- [Write command steps for vectorcraft-cli](vectorcraft/write-command-steps.md): This guide shows you how to write a steps file, a list of VectorCraft commands that vectorcraft-cli run carries out in order without opening a window.
- [Zoom and pan the canvas](vectorcraft/zoom-and-pan-the-canvas.md): This page covers every way to zoom and move around a document: the Zoom and Hand tools, the View menu and its shortcuts, Zoom to Selection, the scroll bars, the mouse wheel, trackpads and touch screens, the zoom list and artboard navigator…

## LightCraft

- [LightCraft](lightcraft/overview.md): LightCraft is a photo library and raw developer.
- [Getting started](lightcraft/getting-started.md)
- [Install and update](lightcraft/install-update.md)
- [Workflows](lightcraft/workflows.md): LightCraft has two main views.
- [Move over from Lightroom](lightcraft/lightroom.md): LightCraft reads Lightroom Classic catalogs (.lrcat files) directly.
- [AI agents](lightcraft/ai-agents.md): Everything you can do in LightCraft’s menus, sliders and tools is a command.
- [Troubleshooting](lightcraft/troubleshooting.md)

## DesignCraft

- [DesignCraft](designcraft/overview.md): DesignCraft is a page layout and publishing app, for magazines, brochures, books, posters and anything else made of pages.
- [Getting started](designcraft/getting-started.md): Shortcuts on this page use Ctrl.
- [Install and update](designcraft/install-update.md)
- [Workflows](designcraft/workflows.md): Shortcuts on this page use Ctrl.
- [InDesign files](designcraft/indesign-files.md): DesignCraft opens InDesign work, and can hand it back.
- [AI agents](designcraft/ai-agents.md): DesignCraft is built so that AI assistants can use it as well as people.
- [Troubleshooting](designcraft/troubleshooting.md)

## FigCraft

- [FigCraft](figcraft/overview.md): FigCraft is an app for designing interfaces: app screens, websites, dashboards and design systems.
- [Getting started](figcraft/getting-started.md)
- [Install and update](figcraft/install-update.md)
- [Workflows](figcraft/workflows.md): FigCraft’s main menu (the button at the top of the left rail) has File, Edit, View, Object, Text, Arrange, Vector, Plugins, Preferences, Libraries and Help.
- [Live sessions](figcraft/live-sessions.md): A live session lets several people work in the same FigCraft file at once.
- [AI agents](figcraft/ai-agents.md): Every menu item, tool and drag in FigCraft runs a command, and AI assistants can run the same commands.
- [Troubleshooting](figcraft/troubleshooting.md)

## TextureCraft

- [TextureCraft](texturecraft/overview.md): TextureCraft is a 3D texture painting app.
- [Getting started](texturecraft/getting-started.md)
- [Install and update](texturecraft/install-update.md)
- [Workflows](texturecraft/workflows.md): TextureCraft has three modes, on the Mode menu and at the right of the top bar:
- [AI agents](texturecraft/ai-agents.md): TextureCraft is built so that AI assistants can use it as well as people.
- [Troubleshooting](texturecraft/troubleshooting.md)

## MaterialCraft

- [MaterialCraft](materialcraft/overview.md): MaterialCraft is a node-based material designer.
- [Getting started](materialcraft/getting-started.md)
- [Install and update](materialcraft/install-update.md)
- [Workflows](materialcraft/workflows.md): On a Mac, use ⌘ in place of Ctrl in the shortcuts below.
- [Troubleshooting](materialcraft/troubleshooting.md)

## StencilCraft

- [StencilCraft](stencilcraft/overview.md): StencilCraft is a desktop studio for preparing vinyl, stencil and laser cut jobs.
- [Getting started](stencilcraft/getting-started.md)
- [Install and update](stencilcraft/install-update.md)
- [Workflows](stencilcraft/workflows.md): On a Mac, use ⌘ in place of Ctrl in keyboard shortcuts.
- [Create a rosette and decorative label](stencilcraft/create-geometric-and-label-artwork.md): These two exercises teach you to build layered artwork from scratch in the Design workspace.
- [Troubleshooting](stencilcraft/troubleshooting.md)

## FontCraft

- [FontCraft](fontcraft/overview.md): FontCraft is the desktop font manager for the Craft App Suite.
- [Getting started](fontcraft/getting-started.md): Build and run FontCraft before following these steps.
- [Install and update](fontcraft/install-update.md)
- [Workflows](fontcraft/workflows.md)
- [Troubleshooting](fontcraft/troubleshooting.md)

## FilmCraft

- [FilmCraft](filmcraft/overview.md): FilmCraft is a non-linear video editor.
- [Getting started](filmcraft/getting-started.md)
- [Install and update](filmcraft/install-update.md)
- [Workflows](filmcraft/workflows.md): FilmCraft’s Edit tab is made of panels: the Project panel, the Source and Program monitors, the Timeline, Effect Controls, Lumetri Color, the mixers and more.
- [AI agents](filmcraft/ai-agents.md): Everything you can do in FilmCraft’s menus, buttons and sliders is a command.
- [Troubleshooting](filmcraft/troubleshooting.md)

## EffectCraft

- [EffectCraft](effectcraft/overview.md): EffectCraft is an app for animated titles, motion graphics and compositing.
- [Getting started](effectcraft/getting-started.md): On a Mac, use ⌘ in place of Ctrl, and Option in place of Alt.
- [Install and update](effectcraft/install-update.md)
- [Workflows](effectcraft/workflows.md): On a Mac, use ⌘ in place of Ctrl, and Option in place of Alt.
- [After Effects projects](effectcraft/after-effects.md): EffectCraft can import After Effects projects, and save projects that After Effects can open.
- [AI agents](effectcraft/ai-agents.md): EffectCraft is built so that AI assistants can use it as well as people.
- [Troubleshooting](effectcraft/troubleshooting.md): On a Mac, use ⌘ in place of Ctrl, and Option in place of Alt.

## AniCraft

- [AniCraft](anicraft/overview.md): AniCraft is an open-source 2D vector animation studio built from scratch in pure Rust.
- [Getting started](anicraft/getting-started.md)
- [Install and update](anicraft/install-update.md)
- [Workflows](anicraft/workflows.md): On macOS, substitute ⌘ for Ctrl in the shortcuts below.
- [Drawing](anicraft/drawing.md): Next: Animating
- [Stroke vs Fill](anicraft/stroke-vs-fill.md): A vector Shape has two components: its stroke and its fill.
- [What is vector art?](anicraft/what-is-vector-art.md): Raster
- [AI agents](anicraft/ai-agents.md): AniCraft is built so that AI assistants can use it as well as people.
- [AniCraft: A Beginner's Guide](anicraft/anicraft-a-beginner-s-guide.md): This is a step-by-step list of short instructions to help you understand the software, and to get you producing animations quickly.
- [Animating](anicraft/animating.md)
- [Combining and Cutting Shapes](anicraft/combining-and-cutting-shapes.md): “Boolean” is a computer graphics term that refers to shapes or objects combining with, intersecting, or excluding each other.
- [Frame-by-Frame Animation](anicraft/frame-by-frame-animation.md): Pose-to-pose is one approach to animation.
- [Keyframe Animation](anicraft/keyframe-animation.md): In classical animation, an animation Director draws a character in a series of poses, called “key” poses:
- [Symbols](anicraft/symbols.md): A Symbol is a piece of artwork that is “protected” from automatic boolean operations.
- [The Timeline](anicraft/the-timeline.md): Before we animate something, let’s explore the AniCraft Timeline.
- [Troubleshooting](anicraft/troubleshooting.md)

## SoundCraft

- [SoundCraft](soundcraft/overview.md): SoundCraft is a digital audio workstation (DAW) for recording, editing and mixing audio.
- [Getting started](soundcraft/getting-started.md)
- [Install and update](soundcraft/install-update.md)
- [Workflows](soundcraft/workflows.md): SoundCraft has two main windows.
- [AI agents](soundcraft/ai-agents.md): SoundCraft is built so that AI assistants can use it as well as people.
- [Troubleshooting](soundcraft/troubleshooting.md)

## LoopCraft

- [LoopCraft](loopcraft/overview.md): LoopCraft is a desktop music production studio and beat maker built around a pattern-based workflow.
- [Getting started](loopcraft/getting-started.md)
- [Install and update](loopcraft/install-update.md)
- [Workflows](loopcraft/workflows.md): On a Mac, use ⌘ in place of Ctrl in keyboard shortcuts.
- [Troubleshooting](loopcraft/troubleshooting.md)

## CADCraft

- [CADCraft](cadcraft/overview.md): CADCraft is a computer-aided design app for 2D drafting.
- [Getting started](cadcraft/getting-started.md)
- [Install and update](cadcraft/install-update.md)
- [Workflows](cadcraft/workflows.md): Every tool in CADCraft is a command.
- [DWG and DXF files](cadcraft/files.md): CADCraft’s own format is DXF.
- [Scripts, LISP and AI agents](cadcraft/automation.md): Everything in CADCraft is a command, so anything you can do by hand you can also script.
- [Troubleshooting](cadcraft/troubleshooting.md)

## WordCraft

- [WordCraft](wordcraft/overview.md): WordCraft is a word processor for writing and designing documents.
- [Getting started](wordcraft/getting-started.md)
- [Install and update](wordcraft/install-update.md)
- [Workflows](wordcraft/workflows.md): WordCraft’s ribbon groups its tools into tabs: Home, Insert, Draw, Design, Layout, References, Mailings, Review, View, Developer, Zotero and Help.
- [Set up your default new document](wordcraft/default-new-document.md): You can set up WordCraft so that new documents start the way you want.
- [Default formatting reference](wordcraft/default-formatting.md): Every new blank document in WordCraft starts from the Normal template, which holds your default font, styles, theme and page setup.
- [Default folder for opening and saving](wordcraft/default-file-location.md): You can choose a folder for WordCraft’s Open and Save As dialogs to start in, such as your documents folder or a shared project folder.
- [AI agents](wordcraft/ai-agents.md): WordCraft is built so that AI assistants can use it as well as people.
- [Languages and spelling](wordcraft/languages.md): English spelling and grammar work as soon as you install WordCraft.
- [Document recovery](wordcraft/recovery.md): While you work, WordCraft keeps a copy of every document with unsaved changes, new drafts included.
- [Troubleshooting](wordcraft/troubleshooting.md)
- [Zotero](wordcraft/zotero.md): WordCraft works with the Zotero desktop app: you get Zotero’s own citation dialog, all of its citation styles, and a bibliography that updates itself.

## GridCraft

- [GridCraft](gridcraft/overview.md): GridCraft is a spreadsheet app for working with numbers and data.
- [Getting started](gridcraft/getting-started.md)
- [Install and update](gridcraft/install-update.md)
- [Workflows](gridcraft/workflows.md): GridCraft’s ribbon groups its tools into tabs: Home, Insert, Draw, Page Layout, Formulas, Data, Review, View and Automate.
- [AI agents](gridcraft/ai-agents.md): GridCraft is built so that AI assistants can use it as well as people.
- [Troubleshooting](gridcraft/troubleshooting.md)

## DeckCraft

- [DeckCraft](deckcraft/overview.md): DeckCraft is an app for making presentations and giving slide shows.
- [Getting started](deckcraft/getting-started.md)
- [Install and update](deckcraft/install-update.md)
- [Workflows](deckcraft/workflows.md): DeckCraft’s ribbon groups its tools into tabs: Home, Insert, Draw, Design, Transitions, Animations, Slide Show, Record, Review and View.
- [Slide shows](deckcraft/slide-shows.md)
- [AI agents](deckcraft/ai-agents.md): Every button in DeckCraft runs a command, and AI assistants can run the same commands.
- [Troubleshooting](deckcraft/troubleshooting.md)

## PdfCraft

- [PdfCraft](pdfcraft/overview.md): PdfCraft is an app for working with PDF files.
- [Getting started](pdfcraft/getting-started.md)
- [Install and update](pdfcraft/install-update.md)
- [Workflows](pdfcraft/workflows.md): PdfCraft groups its tools in the All tools panel on the left: Export a PDF, Fill & Sign, Edit a PDF, Create a PDF, Combine files, Organize pages, Add comments, Scan & OCR, Protect a PDF, Redact a PDF, Compress a PDF, Prepare a form, Add a…
- [Organize pages](pdfcraft/organize-pages.md)
- [Forms and signing](pdfcraft/forms-and-signing.md)
- [AI agents](pdfcraft/ai-agents.md): AI assistants that support the Model Context Protocol (MCP) can use PdfCraft’s tools: open PDFs, read their text, add comments, fill forms, organize pages and save the result.
- [Troubleshooting](pdfcraft/troubleshooting.md)

## Craft Anything

- [Craft Anything](craft-anything/overview.md): Craft Anything studies a website, a desktop or phone app, a game or a file with real inspection tools, then has a coding agent on your computer build your own version and checks it against the original.
- [Getting started](craft-anything/getting-started.md): This guide takes you from installing Craft Anything to your own version of a small website, example.com, rebuilt in Clean room mode.
- [Install and update](craft-anything/install-update.md)
- [Workflows](craft-anything/workflows.md): Each workflow below starts on What do you want to make?
- [Troubleshooting](craft-anything/troubleshooting.md): Start by running the check that comes with the app.

## SolidCraft

- [SolidCraft](solidcraft/overview.md): SolidCraft is an open-source parametric 3D CAD application written in Rust.
- [Getting started](solidcraft/getting-started.md): SolidCraft is built around parametric, timeline-based solid modeling.
- [Install and update](solidcraft/install-update.md)
- [Workflows](solidcraft/workflows.md): SolidCraft provides tools for mechanical modeling, 3D printing preparation, sheet metal design, and automated CAD scripting.
- [Troubleshooting](solidcraft/troubleshooting.md)

## MailCraft

- [MailCraft](mailcraft/overview.md): MailCraft is an open-source mail, calendar, contacts and tasks program written from scratch in Rust.
- [Getting started](mailcraft/getting-started.md)
- [Google app password](mailcraft/google-app-password.md): While Google reviews MailCraft, Sign in with Google works only for invited testers.
- [Install and update](mailcraft/install-update.md): Every release is on the MailCraft Releases page with a SHA256SUMS.txt file to check your download against.
- [Security](mailcraft/security.md): People trust a mail program with years of correspondence and with the sign-ins to their mail.
- [Getting help and support](mailcraft/support.md): MailCraft is free and open source under the MIT licence, written from scratch in Rust.
- [Troubleshooting](mailcraft/troubleshooting.md)
- [Workflows](mailcraft/workflows.md)
