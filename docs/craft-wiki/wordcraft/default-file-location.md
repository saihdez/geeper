<!-- Bajado de https://craft.wiki/apps/wordcraft/default-file-location/ el 2026-12-16 con «pnpm craft-wiki». Texto de Craft Wiki, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). No editar a mano. -->

# Default folder for opening and saving

You can choose a folder for WordCraft’s **Open** and **Save As** dialogs to start in, such as your documents folder or a shared project folder. This is available in the desktop app. The web version uses your browser’s own file picker.

## Choose the folder

1. Choose **File › Options › Save**.

2. Under **File locations**, type the full path of the folder in **Default local file location**, for example `C:\Users\you\Documents\Writing` or `~/Documents/Writing`.

3. Click **Apply**.

The path must be a folder that already exists on your computer. Relative paths and network paths aren’t accepted. If WordCraft can’t use the path, a message under the box says why and the setting stays as it was.

To go back to the system’s usual starting folder, click **Clear**.

## Where the dialogs start

- **Open** starts in your default folder.

- **Save As** for a document you haven’t saved yet starts in your default folder. This also applies to **Export** and saving as PDF, and to **Browse** in **Compare** and **Combine**.

- **Save As** for a document that’s already saved always starts in that document’s own folder.

- Otherwise, once you pick another folder in a dialog, the dialogs start there for the rest of the session instead of the default folder.

If the folder is later moved or deleted, the dialogs start in the system’s usual folder until you choose a new one.

## For AI assistants and scripts

The setting is the `defaultFileLocation` parameter of the `file.options` command. Pass a folder path to set it, or `"auto"` to clear it. Like the other folder settings, an assistant can only set it to a folder inside its allowed read folders. See [AI agents](https://craft.wiki/apps/wordcraft/ai-agents/).
