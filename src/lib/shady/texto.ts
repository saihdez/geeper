/**
 * ShadyAI (docs/DECISIONES.md §39): un chat que conversa con Nemotron o con la IA local y que, con
 * Claude Code o Codex (ChatGPT), cambia un repo en una rama aparte que sólo se integra con el «sí» de la persona.
 * Aquí lo que no toca nada: motores, repos, órdenes y cómo se leen los eventos de Claude Code.
 */
import { z } from "zod";
import { argNivelClaude, argNivelCodex, ImagenesPedido, NIVELES, type Nivel } from "./imagenes";

export const PUERTO_SHADY = 3322;

/** Motores para conversar. «auto» = Nemotron Ultra si hay clave; si no, la IA local. */
export const MOTORES_CHARLA = ["auto", "nemotron-ultra", "nemotron-lightning", "local"] as const;
export type MotorCharla = (typeof MOTORES_CHARLA)[number];

/** Modelos de Claude Code para cambiar código. «auto» = el que Claude Code use por defecto. */
export const MODELOS_CLAUDE = ["auto", "opus", "sonnet"] as const;
export type ModeloClaude = (typeof MODELOS_CLAUDE)[number];

/** Codex con la suscripción de ChatGPT: `chatgpt:auto` o `chatgpt:<modelo>` (los de `modelosChatgpt`). */
const MODELO_CODEX = /^chatgpt:[a-z0-9][\w.-]{0,60}$/i;
export const esModeloCodex = (m: string) => MODELO_CODEX.test(m);
/** Quién cambia el repo: un modelo de Claude Code o uno de ChatGPT por Codex. */
export type ModeloCambio = ModeloClaude | `chatgpt:${string}`;

export const NOMBRE_MOTOR: Record<MotorCharla | `claude-${ModeloClaude}`, string> = {
  auto: "Automático",
  "nemotron-ultra": "Nemotron Ultra (el más capaz, gratis)",
  "nemotron-lightning": "Nemotron Lightning (rápido, gratis)",
  local: "IA de esta computadora (usa la tarjeta; nada sale)",
  "claude-auto": "Claude Code (automático)",
  "claude-opus": "Claude Code con Opus",
  "claude-sonnet": "Claude Code con Sonnet",
};

export const NombreRepo = z.string().regex(/^[a-z][a-z0-9-]{0,40}$/);

/** Un modelo concreto: los de `modelosLocales`, `modelosClaude` y `modelosChatgpt` (modelos-ia.ts). */
const MODELO_LOCAL = /^(claude:(opus|sonnet|haiku)|chatgpt:[a-z0-9][\w.-]{0,60}|basalt:qwen4|lms:[\w.@/][\w.@/-]*|gguf:[\w.-]+\.gguf)$/;

export const PedidoCharla = z.object({
  modo: z.literal("charlar"),
  motor: z.union([z.enum(MOTORES_CHARLA), z.string().max(200).regex(MODELO_LOCAL)]).default("auto"),
  mensajes: z.array(z.object({ rol: z.enum(["persona", "ia"]), texto: z.string().max(20_000) })).min(1).max(60),
});

export const PedidoCambio = z.object({
  modo: z.literal("cambiar"),
  repo: NombreRepo,
  modelo: z.union([z.enum(MODELOS_CLAUDE), z.string().regex(MODELO_CODEX).transform((m) => m as `chatgpt:${string}`)]).default("auto"),
  pedido: z.string().trim().min(3).max(8000),
  /** Cuánto razona el modelo; en otra vuelta sin nivel, sigue con el de la tarea. */
  nivel: z.enum(NIVELES).optional(),
  /** Capturas pegadas con Ctrl+V, como contexto. */
  imagenes: ImagenesPedido.default([]),
  /** Para seguir en la misma tarea (otra vuelta con Claude Code). */
  tarea: z.string().regex(/^[a-z0-9]{6,20}$/).optional(),
});

export type PedidoCharla = z.infer<typeof PedidoCharla>;
export type PedidoCambio = z.infer<typeof PedidoCambio>;

export const Pedido = z.discriminatedUnion("modo", [PedidoCharla, PedidoCambio]);
export type Pedido = z.infer<typeof Pedido>;

/** Lo que nunca hace Claude Code desde ShadyAI: subir, borrar historia, leer secretos. */
export const PROHIBIDO_CLAUDE = [
  "Bash(git push:*)", "Bash(git reset:*)", "Bash(git stash:*)", "Bash(git checkout:*)", "Bash(git clean:*)",
  "Bash(git rebase:*)", "Bash(git merge:*)", "Bash(git worktree:*)", "Bash(rm -rf:*)", "Bash(sudo:*)",
  "Bash(gh:*)", "Bash(vercel:*)", "Bash(supabase:*)", "Bash(railway:*)", "Bash(docker system:*)", "Bash(docker volume:*)",
  "Read(**/.env*)", "Read(**/*.key)", "Read(**/*.pem)", "Read(**/secrets*)", "Read(~/.ssh/**)", "Read(~/.config/**)",
];

/** Lo que sí puede correr sin preguntar: pruebas, tipos, lint y mirar git. */
export const PERMITIDO_CLAUDE = [
  "Bash(pnpm:*)", "Bash(npm test:*)", "Bash(npx tsc:*)", "Bash(npx vitest:*)", "Bash(npx eslint:*)",
  "Bash(git status:*)", "Bash(git diff:*)", "Bash(git log:*)", "Bash(git show:*)", "Bash(git add:*)", "Bash(git commit:*)",
  "Bash(ls:*)", "Bash(wc:*)", "Bash(node:*)", "Bash(python3:*)", "Bash(uv run:*)",
];

export function instruccionesClaude(rama: string): string {
  return [
    `Trabajas desde ShadyAI, en una copia aparte del repo (rama ${rama}). La persona revisa tus cambios y decide si se integran.`,
    "Sigue el CLAUDE.md/AGENTS.md del repo. Si vas a correr pruebas y falta node_modules, primero `pnpm install --frozen-lockfile --prefer-offline`.",
    "No subas nada, no toques datos reales ni la GPU, no leas secretos. Al terminar, haz commit en esta rama (Conventional Commits en español)",
    "y resume en español simple qué cambiaste, qué probaste y qué falta probar.",
  ].join(" ");
}

/**
 * Los argumentos de `codex exec --json` para una vuelta de una tarea. Escribe sólo dentro de la copia aparte y
 * sin red (así no puede subir nada); sin navegador, pantalla ni conectores. No hace commit: el gitdir de la copia
 * está fuera de lo que puede escribir; ShadyAI guarda los cambios al integrar. El pedido va por la entrada.
 */
export function argsCodex(o: { modelo: string[]; sinHerramientas: string[]; hilo?: string; nivel?: Nivel; imagenes?: readonly string[] }): string[] {
  // Con «=», clap no se come el «-» del final como otra imagen. En `resume` van sólo por ruta en el pedido.
  const imagenes = !o.hilo && o.imagenes?.length ? [`--image=${o.imagenes.join(",")}`] : [];
  return [
    "exec",
    ...(o.hilo ? ["resume"] : []),
    ...imagenes,
    "--json", "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check",
    "-c", 'sandbox_mode="workspace-write"', "-c", 'approval_policy="never"',
    ...o.sinHerramientas,
    ...o.modelo,
    ...argNivelCodex(o.nivel ?? "auto"),
    ...(o.hilo ? [o.hilo] : []),
    "-",
  ];
}

export function instruccionesCodex(rama: string): string {
  return [
    `Trabajas desde ShadyAI, en una copia aparte del repo (rama ${rama}). La persona revisa tus cambios y decide si se integran.`,
    "Sigue el AGENTS.md/CLAUDE.md del repo. No tienes red: no instales nada que la pida.",
    "No subas nada, no toques datos reales ni la GPU, no leas secretos (.env*, claves, ~/.ssh, ~/.config). No hagas commit: ShadyAI guarda tus cambios.",
    "Al terminar, resume en español simple qué cambiaste, qué probaste y qué falta probar.",
  ].join(" ");
}

/** Los argumentos de `claude -p` para una vuelta de una tarea. */
export function argsClaude(o: { pedido: string; rama: string; modelo: ModeloClaude; sesion?: string; nueva: boolean; nivel?: Nivel; carpetaImagenes?: string }): string[] {
  return [
    "-p", o.pedido,
    "--output-format", "stream-json", "--verbose",
    "--permission-mode", "acceptEdits",
    "--allowedTools", ...PERMITIDO_CLAUDE,
    "--disallowedTools", ...PROHIBIDO_CLAUDE,
    "--append-system-prompt", instruccionesClaude(o.rama),
    // Las imágenes pegadas se guardan fuera del repo: Claude Code sólo puede leer esa carpeta extra.
    ...(o.carpetaImagenes ? ["--add-dir", o.carpetaImagenes] : []),
    ...argNivelClaude(o.nivel ?? "auto"),
    ...(o.modelo === "auto" ? [] : ["--model", o.modelo]),
    ...(o.sesion ? (o.nueva ? ["--session-id", o.sesion] : ["--resume", o.sesion]) : []),
  ];
}

/** Un paso que la persona ve (texto del agente, una herramienta, el final). */
export interface EventoShady {
  tipo: "texto" | "herramienta" | "fin" | "error" | "aviso";
  texto: string;
}

/** Una línea de `--output-format stream-json` en pasos para la persona (null si no hay nada que mostrar). */
export function leerEventoClaude(linea: string): EventoShady[] {
  let e: { type?: string; subtype?: string; message?: { content?: unknown }; result?: string; is_error?: boolean };
  try {
    e = JSON.parse(linea);
  } catch {
    return [];
  }
  if (e.type === "assistant" && Array.isArray(e.message?.content)) {
    const out: EventoShady[] = [];
    for (const b of e.message.content as { type?: string; text?: string; name?: string; input?: Record<string, unknown> }[]) {
      if (b.type === "text" && b.text?.trim()) out.push({ tipo: "texto", texto: b.text.trim() });
      if (b.type === "tool_use" && b.name) out.push({ tipo: "herramienta", texto: resumenHerramienta(b.name, b.input ?? {}) });
    }
    return out;
  }
  if (e.type === "result") return [{ tipo: e.is_error ? "error" : "fin", texto: (e.result ?? "").trim() || (e.is_error ? "Claude Code no pudo terminar." : "Terminado.") }];
  return [];
}

function resumenHerramienta(nombre: string, input: Record<string, unknown>): string {
  const s = (k: string) => (typeof input[k] === "string" ? (input[k] as string) : "");
  const corto = (t: string) => (t.length > 140 ? `${t.slice(0, 140)}…` : t);
  switch (nombre) {
    case "Read": return `Lee ${s("file_path")}`;
    case "Edit": case "MultiEdit": return `Cambia ${s("file_path")}`;
    case "Write": return `Escribe ${s("file_path")}`;
    case "Bash": return `Corre: ${corto(s("command"))}`;
    case "Grep": return `Busca «${corto(s("pattern"))}»`;
    case "Glob": return `Busca archivos ${s("pattern")}`;
    case "Task": case "Agent": return `Le pide a un ayudante: ${corto(s("description"))}`;
    default: return nombre;
  }
}

/** La conversación como un solo texto para un modelo de chat. */
export function promptCharla(mensajes: { rol: "persona" | "ia"; texto: string }[]): { sistema: string; prompt: string } {
  const sistema =
    "Eres ShadyAI, un asistente de uso general: conversas de cualquier tema que te pregunten, no sólo de Geeper o de programación. " +
    "Responde en español, con tuteo, claro y concreto, en texto plano (sin Markdown: nada de asteriscos ni #). " +
    "Si te piden cambiar código de uno de los repos del dueño (Geeper y sus otros sistemas), explica el plan y sugiere usar el modo «Cambiar un repo».";
  const prompt = mensajes.map((m) => `${m.rol === "persona" ? "Persona" : "ShadyAI"}: ${m.texto}`).join("\n\n") + "\n\nShadyAI:";
  return { sistema, prompt };
}

/** «auto» elige: Nemotron Ultra si hay clave, si no la IA local. */
export function motorElegido(motor: string, hayNube: boolean): string {
  if (motor !== "auto") return motor;
  return hayNube ? "nemotron-ultra" : "local";
}
