<!-- Bajado de https://craft.wiki/apps/wordcraft/ai-agents/ el 2026-12-16 con «pnpm craft-wiki». Texto de Craft Wiki, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). No editar a mano. -->

# AI agents

WordCraft is built so that AI assistants can use it as well as people. Any assistant that supports the [Model Context Protocol](https://modelcontextprotocol.io) (MCP) can create documents, edit them, format them and save them as .docx or PDF. That includes Claude, OpenAI’s Codex, Cursor and GitHub Copilot in VS Code.

> **New to this?:** [Connect an AI assistant](https://craft.wiki/apps/connect-ai/overview/) walks you through it step by step.

## Get the command-line tool

Assistants talk to WordCraft through its command-line tool, `wordcraft-cli`:

- **Windows**: `wordcraft-cli.exe` is next to `wordcraft.exe` in the install folder or portable zip.

- **macOS**: download `wordcraft-cli-<ver>-macos-universal.zip` from the [release page](https://github.com/storytold/wordcraft/releases/latest).

- **Linux `.deb`, `.rpm`, tarball, and FreeBSD**: it’s installed alongside the app.

- **Flatpak**: run it as `flatpak run --command=wordcraft-cli ai.storyteller.wordcraft`.

- **AppImage**: use the tarball instead, which includes it.

Every assistant below starts WordCraft with the same command: `wordcraft-cli mcp`. If the assistant can’t find `wordcraft-cli`, use its full path, for example `C:\Users\you\AppData\Local\Programs\ArtCraft\WordCraft\wordcraft-cli.exe`. Desktop apps often need the full path even when your terminal doesn’t.

## Connect your assistant

### Claude Code

```
claude mcp add wordcraft -- wordcraft-cli mcp
```

### Claude Desktop

Choose **Settings › Developer › Edit Config**, add WordCraft to `claude_desktop_config.json`, then restart Claude:

```
{
"mcpServers": {
"wordcraft": {
"command": "wordcraft-cli",
"args": ["mcp"]
}
}
}
```

### OpenAI Codex and the ChatGPT desktop app

```
codex mcp add wordcraft -- wordcraft-cli mcp
```

The Codex CLI, the Codex IDE extension and the ChatGPT desktop app share this setup, so you only add it once. ChatGPT on the web can’t connect to programs on your computer.

### Cursor

Add WordCraft to `~/.cursor/mcp.json` (or `.cursor/mcp.json` in a project):

```
{
"mcpServers": {
"wordcraft": {
"type": "stdio",
"command": "wordcraft-cli",
"args": ["mcp"]
}
}
}
```

### VS Code with GitHub Copilot

Open the Command Palette, run **MCP: Add Server**, choose **Command (stdio)**, and enter `wordcraft-cli mcp`. Name it `wordcraft`.

### Other assistants

Look for “MCP servers” in your assistant’s settings and add a local (stdio) server with the command `wordcraft-cli` and the argument `mcp`.

## Ask for a document

Once connected, ask in plain words, for example *“Write a one-page project brief as brief.docx, with a heading for each section”*. WordCraft works in the background, with no window, and the assistant can check its own work without screenshots.

## Keep the assistant to certain folders

To stop the assistant reading or writing files outside one folder, add a read folder and a write folder after `wordcraft-cli mcp`:

```
wordcraft-cli mcp --automation-read-root ~/Documents/project --automation-write-root ~/Documents/project/out
```

In a JSON config, put each flag and folder in `args`:

```
"args": ["mcp", "--automation-read-root", "/Users/you/Documents/project",
"--automation-write-root", "/Users/you/Documents/project/out"]
```

The assistant can then only open files inside the read folder, and only save inside the write folder. Leave out the write folder and it can’t save to disk at all. Use full paths in JSON files, since `~` isn’t expanded there.

## Watch it work in the app

To see the assistant’s changes as it makes them, start WordCraft with its control port open, and connect the assistant to the window instead:

```
wordcraft --control 7981
```

Then use `wordcraft-cli mcp --connect 127.0.0.1:7981` as the assistant’s command. In the app, the assistant can also click, press keys and take screenshots. The folder limits above don’t apply here, so it can open and save anywhere you can.

## Use it in the web version

The web version can’t run `wordcraft-cli`, so the setups above don’t reach it. Since version 0.17, it gives the page a JavaScript API instead, `window.wordcraft`, with the same commands. An assistant that can run JavaScript in your browser tab, such as one in a browser extension, can use it:

```
await wordcraft.commands(); // every command WordCraft has
await wordcraft.execute("select.text", { text: "Membership" });
await wordcraft.execute("format.bold", {});
const shot = await wordcraft.screenshot(); // shot.data is a PNG, as base64
```

`docInspect()` describes the document’s structure and `uiInspect()` the window. WordCraft answers each call on its next frame, so keep its tab visible while the assistant works: in a hidden tab, calls can wait until they fail after 30 seconds. Any script running on the page can use `window.wordcraft`, the same as the page’s own scripts.

## Tell its edits apart from yours

Tracked changes and comments carry the author’s name. Give the assistant its own name, so reviewers can see which edits it made, by adding `--author`:

```
wordcraft-cli mcp --author "Claude (copyedit)"
```

Then ask it to turn on track changes before it edits.

## Language packs

An assistant can install Language packs only if you’ve turned downloading on in the app yourself, by clicking **Install** or **Add a language…** in **File › Options › Language**. It can’t turn downloading on by itself.

## From the command line

`wordcraft-cli` also works on its own, without an assistant:

```
wordcraft-cli convert report.docx report.pdf # convert to docx, pdf, odt, rtf, html, md, tex, txt or png
wordcraft-cli text report.docx # print the text
```

More commands:

```
wordcraft-cli info report.docx # pages, words and properties, as JSON
wordcraft-cli inspect report.docx # the document's structure, as JSON
wordcraft-cli render report.docx page2.png --page 2 # draw one page as a picture
wordcraft-cli commands # every command WordCraft has (add --json for a list a script can read)
```

`convert` can do more than change the format. Add `--markup` for a PDF or picture with comments beside the pages and tracked changes shown, and `--update-fields` to refresh fields such as the table of contents before saving. It also writes `.xml` (Word XML) and `.json`.

`run` applies commands to a file without opening a window, then saves the result:

```
wordcraft-cli run --file report.docx --cmd 'select.text={"text":"Membership"}' --cmd format.bold --save out.docx
```

This selects the word “Membership” and makes it bold. Each `--cmd` is a command from `wordcraft-cli commands` and its settings as JSON. Add `--author` to name who tracked changes and comments are by. `wordcraft-cli zotero` runs a Zotero command on a document while Zotero is open.

For scripting WordCraft’s commands, see the [developer documentation on GitHub](https://github.com/storytold/wordcraft/blob/main/docs/mcp.md).
