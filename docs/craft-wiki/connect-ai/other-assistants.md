<!-- Bajado de https://craft.wiki/apps/connect-ai/other-assistants/ el 2026-12-16 con «pnpm craft-wiki». Texto de Craft Wiki, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). No editar a mano. -->

# Step 2: Other assistants

Any assistant that supports **local** MCP servers, ones that run on your computer, can use a Craft app. Some assistants only connect to servers on the internet, such as ChatGPT on the web; they can’t use a Craft app.

Look in its settings for **MCP**, **MCP servers**, **tools** or **connectors**, and add a server with these details:

| Setting | What to enter |
| --- | --- |
| Type or transport | **Local**, **stdio** or **command**. Not a URL, HTTP or SSE server |
| Name | Your app’s name in lower case, such as `wordcraft` |
| Command | The full path from [Step 1](https://craft.wiki/apps/connect-ai/find-your-app/) |
| Arguments | The arguments from Step 1, such as `mcp`, one per line or field |

Many assistants use the same settings file layout as the Claude desktop app:

```
{
"mcpServers": {
"wordcraft": {
"command": "/Users/sam/Tools/wordcraft-cli",
"args": ["mcp"]
}
}
}
```

The [Claude desktop app page](https://craft.wiki/apps/connect-ai/claude-desktop/#3-add-your-craft-app) explains each part.

## Models that run on your computer

Apps that run a model on your own computer, such as LM Studio, can also use MCP servers. Choose a model that supports **tool use** (sometimes called function calling); a model without it can’t use the Craft app at all. Smaller models may struggle with long tasks.

Next: [Try it out](https://craft.wiki/apps/connect-ai/try-it-out/).
