/**
 * ChatGPT con la suscripción de la persona, a través del Codex CLI oficial de OpenAI que ella tiene instalado
 * y con la sesión de ChatGPT iniciada (`codex login`). Igual que con Claude (DECISIONES §49 y §57): Geeper no
 * ofrece su propio inicio de sesión ni lee ni guarda credenciales. Sólo se usa si la persona lo elige.
 * `GEEPER_CHATGPT=0` lo apaga; `GEEPER_CHATGPT=<ruta>` usa otro `codex`.
 */
import { anotarUso } from "./uso-modelos";
import { execFile } from "node:child_process";
import type { Contexto } from "./shady/contexto";
import { conCuentas, entornoDeCuenta, leerLista, ordenDeUso, visibles } from "./cuentas-lista";
import { writeFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { programaInstalado } from "@/lib/instalar-programa";
import { comoAbrir } from "@/lib/programa-windows";

export interface ModeloChatgpt {
  slug: string;
  nombre: string;
}

/** Un nombre de modelo de Codex («gpt-6.2-sol»); evita que un valor guardado se cuele como opción. */
const NOMBRE_MODELO = /^[a-z0-9][\w.-]{0,60}$/i;

export const modeloChatgptValido = (valor: string) => valor === "auto" || NOMBRE_MODELO.test(valor);

/** El `codex` de la persona; una app abierta desde el menú no hereda el PATH de su terminal. */
export function rutaCodex(env = process.env, home = os.homedir()): string | null {
  if (env.GEEPER_CHATGPT === "0") return null;
  if (env.GEEPER_CHATGPT) return env.GEEPER_CHATGPT;
  // En las pruebas nunca se llama al Codex real (gastaría la suscripción).
  if (env.VITEST) return null;
  const nvm = path.join(home, ".nvm", "versions", "node");
  const candidatos = [
    path.join(home, ".local", "bin", "codex"),
    ...(existsSync(nvm) ? readdirSync(nvm).sort().reverse().map((v) => path.join(nvm, v, "bin", "codex")) : []),
    ...(env.PATH ?? "").split(path.delimiter).map((d) => path.join(d, process.platform === "win32" ? "codex.cmd" : "codex")),
    // El que instaló Geeper (src/lib/instalar-programa.ts), si la persona no tiene uno propio.
    programaInstalado("codex") ?? "",
  ];
  return candidatos.find((c) => existsSync(c)) ?? null;
}

/** Sin claves de API: así nunca cobra por uso, sólo cuenta contra la suscripción. */
export function entornoCodex(cmd: string, cuenta: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, ...cuenta };
  for (const k of ["OPENAI_API_KEY", "CODEX_API_KEY", "OPENAI_BASE_URL", "ELECTRON_RUN_AS_NODE"]) delete env[k];
  // `codex` es un script de node: que encuentre el node que lo instaló.
  if (path.isAbsolute(cmd)) env.PATH = `${path.dirname(cmd)}${path.delimiter}${env.PATH ?? ""}`;
  return env;
}

/** La última línea con sentido de lo que Codex dijo al fallar. */
const motivo = (t: string) =>
  t.replace(/\x1b\[[0-9;]*m/g, "").trim().split("\n").filter((l) => l.trim()).slice(-2).join(" ").slice(0, 300);

function correr(
  cmd: string,
  args: string[],
  op: { timeout: number; cwd: string; signal?: AbortSignal; entrada?: string; cuenta?: Record<string, string> },
): Promise<{ salida: string; err: string }> {
  return new Promise((ok, mal) => {
    const a = comoAbrir(cmd, args, entornoCodex(cmd, op.cuenta));
    const hijo = execFile(a.cmd, a.args, { cwd: op.cwd, env: a.env, timeout: op.timeout, signal: op.signal, maxBuffer: 16 * 1024 * 1024, windowsHide: true }, (e, salida, err) =>
      e ? mal(new Error(motivo(err || salida || e.message))) : ok({ salida, err }),
    );
    hijo.stdin?.on("error", () => {});
    hijo.stdin?.end(op.entrada ?? "");
  });
}

const sesiones = new Map<string, { hasta: number; hay: Promise<boolean> }>();

/** ¿Esa cuenta de Geeper (o la de la terminal) tiene la sesión de ChatGPT iniciada (no una clave de API)? */
export function sesionChatgpt(id: string): Promise<boolean> {
  const cmd = rutaCodex();
  if (!cmd) return Promise.resolve(false);
  const c = sesiones.get(id);
  if (c && c.hasta > Date.now()) return c.hay;
  const hay = correr(cmd, ["login", "status"], { timeout: 15_000, cwd: os.tmpdir(), cuenta: entornoDeCuenta("chatgpt", id) }).then(
    ({ salida, err }) => /logged in using chatgpt/i.test(`${salida}\n${err}`),
  ).catch(() => false);
  sesiones.set(id, { hasta: Date.now() + 60_000, hay });
  return hay;
}

/** ¿Hay alguna cuenta de ChatGPT con la sesión iniciada? */
export async function haySuscripcionChatgpt(): Promise<boolean> {
  const hay = await Promise.all(visibles(leerLista().chatgpt).map((c) => sesionChatgpt(c.id)));
  return hay.some(Boolean);
}

/** Lo que imprime `codex debug models`, en la lista que se ofrece (pura). */
export function leerCatalogo(json: string): ModeloChatgpt[] {
  let d: unknown;
  try {
    d = JSON.parse(json);
  } catch {
    return [];
  }
  const lista = (Array.isArray(d) ? d : (d as { models?: unknown } | null)?.models) as
    | { slug?: string; display_name?: string; visibility?: string; priority?: number }[]
    | undefined;
  if (!Array.isArray(lista)) return [];
  return lista
    .filter((m) => m.visibility === "list" && typeof m.slug === "string" && NOMBRE_MODELO.test(m.slug))
    .sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99))
    .map((m) => ({ slug: m.slug!, nombre: (m.display_name || m.slug!).replace(/-/g, " ") }));
}

let catalogo: { hasta: number; modelos: ModeloChatgpt[] } | null = null;
/** Tras iniciar sesión: que la próxima consulta vuelva a mirar la sesión y el catálogo. */
export function olvidarSesionChatgpt(): void {
  sesiones.clear();
  catalogo = null;
}

/** Los modelos que la suscripción puede usar, del catálogo del propio Codex (cambian seguido). */
export async function modelosDeChatgpt(): Promise<ModeloChatgpt[]> {
  const cmd = rutaCodex();
  if (!cmd || !(await haySuscripcionChatgpt())) return [];
  if (catalogo && catalogo.hasta > Date.now()) return catalogo.modelos;
  const modelos = await correr(cmd, ["debug", "models"], { timeout: 20_000, cwd: os.tmpdir(), cuenta: entornoDeCuenta("chatgpt", ordenDeUso(leerLista().chatgpt)[0] ?? "terminal") })
    .then(({ salida }) => leerCatalogo(salida))
    .catch(() => []);
  catalogo = { hasta: Date.now() + 10 * 60_000, modelos };
  return modelos;
}

/**
 * Lo que Codex nunca usa desde Geeper: ni terminal ni navegador ni control de la pantalla ni las apps,
 * complementos o memorias de la persona. Con esto, `--ignore-user-config` (sin sus conectores) y la carpeta
 * de sólo lectura, Codex sólo escribe la respuesta (o usa las herramientas MCP que se le den).
 */
export function sinHerramientasCodex(o: { terminal?: boolean } = {}): string[] {
  const apagar = ["browser_use", "browser_use_external", "in_app_browser", "computer_use", "apps", "plugins", "memories", ...(o.terminal ? [] : ["shell_tool"])];
  return [...apagar.flatMap((f) => ["--disable", f]), "-c", 'web_search="disabled"'];
}

/** Elegir un modelo concreto; «auto» deja el que Codex usa por defecto. */
export const argModeloCodex = (modelo: string) => (modelo !== "auto" && NOMBRE_MODELO.test(modelo) ? ["--model", modelo] : []);

/** Los argumentos de `codex exec` para sólo escribir (pura). */
export function contextoCodex({ nivel, imagenes, rapido }: Contexto, dir: string): string[] {
  const args = nivel ? ["-c", `model_reasoning_effort="${nivel}"`] : [];
  // La velocidad «fast» de los modelos de ChatGPT (2x o 1.5x, con más consumo).
  if (rapido) args.push("-c", 'service_tier="fast"');
  imagenes?.forEach(({ tipo, datos }, i) => {
    const archivo = path.join(dir, `imagen-${i}.${tipo.split("/")[1]}`);
    writeFileSync(archivo, datos, { encoding: "base64", mode: 0o600 });
    args.push("--image", archivo);
  });
  return args;
}

export function argumentosCodex(modelo: string, archivoRespuesta: string, contexto: string[] = []): string[] {
  return [
    "exec",
    "--ignore-user-config", "--ignore-rules", "--ephemeral",
    "--sandbox", "read-only",
    "--skip-git-repo-check",
    "--color", "never",
    ...sinHerramientasCodex(),
    ...argModeloCodex(modelo),
    ...contexto,
    "--output-last-message", archivoRespuesta,
    "-",
  ];
}

export async function preguntarChatgpt(
  prompt: string,
  modelo: string,
  op: Contexto & { sistema?: string; json?: boolean; timeout?: number; signal?: AbortSignal } = {},
): Promise<string> {
  const cmd = rutaCodex();
  if (!cmd) throw new Error("Codex no está instalado.");
  const sistema = [op.sistema, op.json === false ? "" : "Responde sólo con el JSON pedido, sin texto alrededor."].filter(Boolean).join("\n\n");
  const pedido = [sistema, prompt].filter(Boolean).join("\n\n");
  // Una carpeta vacía por pedido: no hay nada que leer y ahí queda la respuesta.
  const dir = mkdtempSync(path.join(os.tmpdir(), "geeper-codex-"));
  try {
    const archivo = path.join(dir, "respuesta.txt");
    // Con la cuenta elegida; si se queda sin uso, con la siguiente (src/servicios/cuentas-lista.ts).
    const { salida, err } = await conCuentas("chatgpt", (cuenta) => correr(cmd, argumentosCodex(modelo, archivo, contextoCodex(op, dir)), { timeout: op.timeout ?? 300_000, signal: op.signal, entrada: pedido, cwd: dir, cuenta }));
    // Codex cierra con «tokens used» y el total en la línea siguiente.
    const total = /tokens used:?\s*([\d.,]+)/i.exec(`${err}\n${salida}`)?.[1];
    anotarUso("chatgpt", modelo, { tokens: total ? Number(total.replace(/\D/g, "")) : undefined });
    let texto = "";
    try {
      texto = readFileSync(archivo, "utf8").trim();
    } catch {
      // Sin archivo: Codex terminó sin responder.
    }
    if (!texto) throw new Error("respuesta vacía");
    return texto;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Un paso que la persona ve (mismo formato que los de Claude Code en ShadyAI y el asistente de programas). */
export interface EventoCodex {
  tipo: "texto" | "herramienta" | "fin" | "error" | "aviso";
  texto: string;
  /** De un comando: entero y si falló (shady/evidencia.ts). */
  comando?: string;
  fallo?: boolean;
}

/** Una línea de `codex exec --json` en pasos para la persona, y el id de la conversación si llega (pura). */
export function leerEventoCodex(linea: string): { eventos: EventoCodex[]; hilo?: string } {
  let e: { type?: string; thread_id?: string; message?: string; error?: { message?: string }; item?: Record<string, unknown> };
  try {
    e = JSON.parse(linea);
  } catch {
    return { eventos: [] };
  }
  if (e.type === "thread.started" && typeof e.thread_id === "string") return { eventos: [], hilo: e.thread_id };
  if (e.type === "turn.failed") return { eventos: [{ tipo: "error", texto: e.error?.message ?? "Codex no pudo terminar." }] };
  if (e.type === "error" && e.message) return { eventos: [{ tipo: "error", texto: e.message }] };
  if (e.type === "turn.completed") return { eventos: [{ tipo: "fin", texto: "Terminado." }] };
  if (e.type !== "item.completed" || !e.item) return { eventos: [] };
  const it = e.item;
  const s = (k: string) => (typeof it[k] === "string" ? (it[k] as string) : "");
  const corto = (t: string) => (t.length > 140 ? `${t.slice(0, 140)}…` : t);
  switch (it.type) {
    case "agent_message":
      return { eventos: s("text").trim() ? [{ tipo: "texto", texto: s("text").trim() }] : [] };
    case "command_execution":
      return { eventos: [{ tipo: "herramienta", texto: `Corre: ${corto(s("command"))}`, comando: s("command").slice(0, 2000), ...(typeof it.exit_code === "number" && it.exit_code !== 0 ? { fallo: true } : {}) }] };
    case "file_change": {
      const cambios = Array.isArray(it.changes) ? (it.changes as { path?: string }[]).map((c) => c.path).filter(Boolean) : [];
      return { eventos: [{ tipo: "herramienta", texto: `Cambia ${cambios.join(", ") || "archivos"}` }] };
    }
    case "mcp_tool_call":
      return { eventos: [{ tipo: "herramienta", texto: `Usa ${s("tool") || "una herramienta"}` }] };
    default:
      return { eventos: [] };
  }
}
