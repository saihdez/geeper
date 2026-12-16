<!-- Bajado de https://craft.wiki/apps/wordcraft/default-formatting/ el 2026-12-16 con «pnpm craft-wiki». Texto de Craft Wiki, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). No editar a mano. -->

# Default formatting reference

Every new blank document in WordCraft starts from the **Normal template**, which holds your default font, styles, theme and page setup. This page covers how the template works. To choose your own defaults, follow [Set up your default new document](https://craft.wiki/apps/wordcraft/default-new-document/).

Until you save a default, WordCraft uses its built-in formatting. The template never holds text, headers, footers or pictures. Documents you open are never changed: a `.docx`, `.doc`, `.rtf` or `.odt` file keeps its own formatting.

## Reset to the built-in formatting

1.
Choose **File › Options › Advanced**.

2.
Under **Default formatting**, click **Reset…**.

3.
Click **Reset** to confirm. Your saved defaults can’t be recovered.

New documents then use WordCraft’s built-in formatting again. Documents you already have aren’t changed.

## Where the template is kept

The template is a Word template file called `Normal.dotx` in WordCraft’s settings folder:

| System | Folder |
| --- | --- |
| Windows | `%APPDATA%\WordCraft` |
| macOS | `~/Library/Application Support/WordCraft` |
| Linux and BSD | `$XDG_CONFIG_HOME/wordcraft`, which is `~/.config/wordcraft` unless you’ve set `XDG_CONFIG_HOME` |

The file doesn’t exist until you save your first default. WordCraft only uses a `Normal.dotx` it created itself, so putting your own document there under that name has no effect.

In the web version, the template is saved in your browser’s storage for the site. Clearing the site’s data removes it.

## If the template is damaged

If the file is damaged, new documents use the built-in formatting and WordCraft shows a message in the status bar. The next **Set As Default** replaces the damaged file.

If WordCraft can’t read the file at all, for example because of its permissions, **Set As Default** stops with a message and leaves the file as it is, so your saved defaults aren’t lost.

## After a WordCraft update

Once you’ve saved font, paragraph or style defaults, the template keeps WordCraft’s built-in styles as they were at that save. Styles changed in later WordCraft updates don’t reach your new documents until you reset the template. A template that holds only page setup doesn’t do this.

## Not available yet

The **Paragraph** and **Page Setup** dialogs don’t have a **Set As Default** button yet. AI assistants and scripts can already set those defaults with the `para.setDefault` and `layout.setDefault` commands. See [AI agents](https://craft.wiki/apps/wordcraft/ai-agents/).

## For AI assistants and scripts

| Command | What it does |
| --- | --- |
| `format.setDefault` | Font defaults (Font › Set As Default). |
| `para.setDefault` | Paragraph defaults. |
| `layout.setDefault` | Page setup defaults. |
| `styles.setDefault` | Saves a style into the template. |
| `design.setDefault` | Saves the style set, theme and paragraph spacing. |
| `defaults.reset` | Resets the template to the built-in formatting. |

`format.setDefault`, `para.setDefault` and `design.setDefault` take a `scope`. With `"scope": "new"`, the default, they change the open document and save to the template. With `"scope": "document"`, they change only the open document. `layout.setDefault` and `styles.setDefault` save what the document already has (its page setup, or a style) to the template: with `"scope": "document"` they change nothing. `defaults.reset` can’t be undone and doesn’t change open documents.

An assistant connected to the running app can change the template. A headless session (`wordcraft-cli mcp --headless`) can’t.
