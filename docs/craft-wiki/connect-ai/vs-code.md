<!-- Bajado de https://craft.wiki/apps/connect-ai/vs-code/ el 2026-12-16 con «pnpm craft-wiki». Texto de Craft Wiki, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). No editar a mano. -->

# Step 2: VS Code with GitHub Copilot

VS Code can add an MCP server for you through a short series of questions.

## 1. Set up Copilot

Install [VS Code](https://code.visualstudio.com), then sign in to GitHub Copilot from the Copilot icon in the status bar.

## 2. Add your Craft app

1.
Open the Command Palette: **Ctrl+Shift+P** on Windows and Linux, **Cmd+Shift+P** on macOS.

2.
Type **MCP: Add Server** and press **Enter**.

3.
Choose **Command (stdio)**.

4.
Enter the full path from [Step 1](https://craft.wiki/apps/connect-ai/find-your-app/), a space, and the arguments, for example:

```
"C:\Users\sam\AppData\Local\Programs\ArtCraft\WordCraft\wordcraft-cli.exe" mcp
```

5.
For the name, enter your app’s name in lower case, such as `wordcraft`.

6.
Choose **Global** to use it in every window, or **Workspace** for this folder only.

VS Code saves it to a file called `mcp.json` and opens it, so you can check it.

## 3. Start it and check

1. Open the Command Palette again and run **MCP: List Servers**. Your app should be listed as running.

2. If it isn’t running, select it and choose **Start Server**. The first time it starts, VS Code asks whether you trust the server; choose **Trust**.

3. In the Copilot Chat view, switch to **Agent** mode, then open the tools button in the message box. Your app’s tools are listed there.

Next: [Try it out](https://craft.wiki/apps/connect-ai/try-it-out/).
