/**
 * Reglas puras del chat con los programas (programa-chat.ts): qué opciones de control entiende cada app Craft
 * y los argumentos de Claude Code. Cada app las llama distinto (`--bridge` o `--connect`), así que se leen de
 * la ayuda de su propio CLI en vez de fijarlas.
 */

export interface Control {
  /** Opción del `<app>-cli mcp` que se engancha a la app abierta. */
  puente: "--bridge" | "--connect" | "--attach";
  /** La app y el puente piden una clave. */
  clave: boolean;
  /** Se puede encerrar en una carpeta lo que lee y escribe. */
  carpetas: boolean;
}

/** Con el texto de `<app>-cli mcp --help`; null si la app no se puede controlar abierta. */
export function controlDe(ayudaMcp: string): Control | null {
  const puente = (["--bridge", "--connect", "--attach"] as const).find((f) => new RegExp(`${f}\\b`).test(ayudaMcp)) ?? null;
  if (!puente) return null;
  return { puente, clave: /--control-token/.test(ayudaMcp), carpetas: /--automation-read-root/.test(ayudaMcp) };
}

export const argsApp = (c: Control, puerto: number, o: { clave: string; carpeta: string }): string[] => [
  "--control", String(puerto),
  ...(c.clave ? ["--control-token-file", o.clave] : []),
  ...(c.carpetas ? ["--automation-read-root", o.carpeta, "--automation-write-root", o.carpeta] : []),
];

export const argsMcp = (c: Control, puerto: number, o: { clave: string; carpeta: string }): string[] => [
  "mcp", c.puente, c.puente === "--bridge" ? `127.0.0.1:${puerto}` : String(puerto),
  ...(c.clave ? ["--control-token-file", o.clave] : []),
  // Con puente, las carpetas las impone la app abierta; sin él (clave aparte) algunos CLI las rechazan.
];

/** `guia`: lo que dice craft.wiki de este programa (craft-wiki.ts, `guiaDe`), para usarlo como lo usaría alguien que lo conoce. */
/**
 * `otras`: lo que, según el mapa de Geeper (conocimiento.ts), encaja con el pedido fuera de este programa; si el
 * pedido se hace mejor ahí, la IA lo dice en vez de forzarlo aquí.
 */
export const instrucciones = (nombre: string, carpeta: string, guia?: string | null, otras?: string | null) =>
  [
    `Controlas ${nombre}, que está abierto en la pantalla de la persona, con las herramientas del servidor «programa». Todo lo que hagas se ve en vivo.`,
    "Haz lo que pida directamente en el programa. Primero mira el estado del documento si lo necesitas; no inventes resultados: sólo di que hiciste algo si la herramienta respondió bien.",
    `Los archivos sólo se leen y guardan dentro de ${carpeta}. Si la persona pide usar uno de otro lugar, dile que lo copie ahí.`,
    "No sobrescribas ni borres trabajo sin preguntar. Responde en español, con tuteo, en pocas palabras y sin nombres técnicos de herramientas.",
    guia
      ? `\n\nGuía oficial de ${nombre} (craft.wiki, en inglés): úsala para elegir la forma correcta de hacer cada cosa y para explicarle a la persona dónde está en los menús.\n${guia}`
      : "",
    otras
      ? `\n\nOtras partes de Geeper que encajan con este pedido: si alguna lo hace mejor o más fácil que ${nombre}, díselo a la persona en una frase (no la abras tú).\n${otras}`
      : "",
  ].join(" ").trimEnd();

/** Codex no lee un mcp.json: el servidor del programa va en `-c` (valores TOML; JSON sirve para cadenas y listas). */
export const mcpCodex = (nombre: string, comando: string, args: string[]): string[] => [
  "-c", `mcp_servers.${nombre}.command=${JSON.stringify(comando)}`,
  "-c", `mcp_servers.${nombre}.args=${JSON.stringify(args)}`,
];

/**
 * Los argumentos de `codex exec --json` (ChatGPT con la suscripción): sin terminal ni nada de la computadora,
 * sólo las herramientas MCP del programa abierto. `hilo` sigue una conversación ya empezada. El pedido va por
 * la entrada (`-`), con las instrucciones delante (Codex no tiene `--append-system-prompt`).
 */
export function argsChatCodex(o: { mcp: string[]; sinHerramientas: string[]; modelo: string[]; hilo?: string }): string[] {
  return [
    "exec",
    ...(o.hilo ? ["resume"] : []),
    "--json", "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check",
    "-c", 'sandbox_mode="read-only"', "-c", 'approval_policy="never"',
    ...o.sinHerramientas,
    ...o.modelo,
    ...o.mcp,
    ...(o.hilo ? [o.hilo] : []),
    "-",
  ];
}

/** Los argumentos de `claude -p`: sólo las herramientas del programa abierto, nada de la computadora. */
export function argsChat(o: { pedido: string; config: string; nombre: string; carpeta: string; sesion: string; nueva: boolean; modelo?: string; guia?: string | null; otras?: string | null }): string[] {
  return [
    "-p", o.pedido,
    ...(o.modelo && o.modelo !== "auto" ? ["--model", o.modelo] : []),
    "--output-format", "stream-json", "--verbose",
    "--mcp-config", o.config,
    "--strict-mcp-config",
    "--tools", "",
    "--allowedTools", "mcp__programa",
    "--setting-sources", "project",
    "--append-system-prompt", instrucciones(o.nombre, o.carpeta, o.guia, o.otras),
    ...(o.nueva ? ["--session-id", o.sesion] : ["--resume", o.sesion]),
  ];
}
