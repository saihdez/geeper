/**
 * Escribir con la suscripción de Claude de la persona, a través del Claude Code oficial que ella tiene
 * instalado y con la sesión iniciada. Geeper no pide, lee ni guarda credenciales de Claude: Anthropic no
 * permite que otra app ofrezca el inicio de sesión de claude.ai (DECISIONES §49). Sólo se usa si la persona
 * lo elige en el selector. `GEEPER_CLAUDE=0` lo apaga.
 */
import { entradaClaude, opcionesClaude, type Contexto } from "./shady/contexto";
import { sinLecturasDeCache, tokensDeUso } from "./shady/tokens";
import { anotarUso } from "./uso-modelos";
import { execFile } from "node:child_process";
import { conCuentas, entornoDeCuenta, leerLista, visibles } from "./cuentas-lista";
import { versionesClaude } from "./claude-version";
import { comoAbrir, programaClaude } from "@/lib/programa-windows";
import os from "node:os";

export const MODELOS_CLAUDE_TEXTO = [
  { valor: "sonnet", nombre: "Claude Sonnet" },
  { valor: "opus", nombre: "Claude Opus" },
  { valor: "fable", nombre: "Claude Fable" },
  { valor: "haiku", nombre: "Claude Haiku" },
  { valor: "claude-fable-5-1", nombre: "Claude Fable 5.1" },
  { valor: "claude-haiku-4-5", nombre: "Claude Haiku 4.5" },
] as const;

/** Un modelo de Claude que la persona agregó a mano: un alias de Claude Code o un id completo («claude-…»). */
export const MODELO_CLAUDE_PROPIO = /^(fable|opus|sonnet|haiku|claude-[a-z0-9][a-z0-9.-]{1,60})$/;

function programa(): string | null {
  const fijado = process.env.GEEPER_CLAUDE;
  if (fijado === "0") return null;
  // En las pruebas nunca se llama al Claude real (gastaría la suscripción).
  return fijado || (process.env.VITEST ? null : programaClaude());
}

/** Sin claves de API: así nunca cobra por uso, sólo cuenta contra la suscripción. */
function entorno(cuenta: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, ...versionesClaude(), ...cuenta };
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  return env;
}

function correr(cmd: string, args: string[], op: { timeout: number; signal?: AbortSignal; entrada?: string; cuenta?: Record<string, string> }): Promise<string> {
  return new Promise((ok, mal) => {
    // Desde la carpeta temporal: que no lea las instrucciones de ningún proyecto.
    const a = comoAbrir(cmd, args, entorno(op.cuenta));
    const hijo = execFile(a.cmd, a.args, { cwd: os.tmpdir(), env: a.env, timeout: op.timeout, signal: op.signal, maxBuffer: 16 * 1024 * 1024, windowsHide: true }, (e, salida, err) =>
      e ? mal(new Error((salida || err || e.message).trim().slice(0, 300))) : ok(salida),
    );
    hijo.stdin?.on("error", () => {});
    hijo.stdin?.end(op.entrada ?? "");
  });
}

const sesiones = new Map<string, { hasta: number; info: Promise<{ hay: boolean; correo: string | null }> }>();
/** Tras iniciar o cerrar sesión: que la próxima consulta vuelva a mirar. */
export function olvidarSesionClaude(): void {
  sesiones.clear();
}

/** ¿Esa cuenta de Geeper (o la de la terminal) tiene iniciada la sesión de una suscripción? */
export function sesionClaude(id: string): Promise<boolean> {
  return infoClaude(id).then((i) => i.hay);
}

/** La sesión de esa cuenta y su correo (para distinguirla de las demás). */
export function infoClaude(id: string): Promise<{ hay: boolean; correo: string | null }> {
  const cmd = programa();
  if (!cmd) return Promise.resolve({ hay: false, correo: null });
  const c = sesiones.get(id);
  if (c && c.hasta > Date.now()) return c.info;
  const info = correr(cmd, ["auth", "status"], { timeout: 15_000, cuenta: entornoDeCuenta("claude", id) }).then(
    (s) => {
      const d = JSON.parse(s) as { loggedIn?: boolean; authMethod?: string; email?: string };
      const hay = d.loggedIn === true && d.authMethod === "claude.ai";
      return { hay, correo: hay && typeof d.email === "string" ? d.email : null };
    },
  ).catch(() => ({ hay: false, correo: null }));
  sesiones.set(id, { hasta: Date.now() + 60_000, info });
  return info;
}

/** ¿Hay alguna cuenta de Claude con la sesión de una suscripción iniciada? */
export async function haySuscripcionClaude(): Promise<boolean> {
  const hay = await Promise.all(visibles(leerLista().claude).map((c) => sesionClaude(c.id)));
  return hay.some(Boolean);
}

/** Lo que nunca lee Claude, aunque tenga carpetas para leer (también vale para Grep y Glob). */
const SECRETOS_CLAUDE = ["Read(**/.env*)", "Read(**/*.key)", "Read(**/*.pem)", "Read(**/secrets*)", "Read(~/.ssh/**)", "Read(~/.config/**)", "Read(**/.vercel/**)"];

type OpcionesPregunta = Contexto & { sistema?: string; json?: boolean; timeout?: number; signal?: AbortSignal; leer?: string[];
  /** Las únicas herramientas de sus conectores que puede usar (geepy-conectores.ts). Con esto no lee archivos. */
  conectores?: string[] };

/**
 * Los argumentos de `claude -p` para una pregunta. Sin herramientas, conectores, configuración ni memoria de la
 * persona; con `leer`, además puede buscar y leer (sólo leer) en esas carpetas, nunca secretos.
 */
export function argsPregunta(modelo: string, op: OpcionesPregunta, sistema: string): string[] {
  const base = ["-p", "--model", modelo, ...opcionesClaude(op), "--output-format", ...(op.imagenes?.length ? ["stream-json", "--verbose"] : ["json"])];
  const cierre = ["--no-session-persistence", ...(sistema ? ["--system-prompt", sistema] : [])];
  // Los conectores se cargan de a uno con ToolSearch (todos juntos son 600.000 tokens) y lo que no está en la lista se niega.
  if (op.conectores) return [...base, "--tools", "ToolSearch", "--permission-mode", "dontAsk", "--disable-slash-commands", "--settings", '{"disableAllHooks":true}',
    "--allowedTools", "ToolSearch", ...op.conectores, ...cierre];
  const leer = op.leer?.length
    ? ["--tools", "Read,Grep,Glob", "--allowedTools", "Read", "Grep", "Glob", "--disallowedTools", ...SECRETOS_CLAUDE, "--add-dir", ...op.leer]
    : ["--tools", ""];
  return [...base, ...leer, "--safe-mode", "--strict-mcp-config", ...cierre];
}

export async function preguntarClaude(
  prompt: string,
  modelo: string,
  op: OpcionesPregunta = {},
): Promise<string> {
  const cmd = programa();
  if (!cmd) throw new Error("Claude Code no está disponible.");
  const sistema = [op.sistema, op.json === false ? "" : "Responde sólo con el JSON pedido, sin texto alrededor."].filter(Boolean).join("\n\n");
  // Con la cuenta elegida; si se queda sin uso, con la siguiente (src/servicios/cuentas-lista.ts).
  const salida = await conCuentas("claude", (cuenta) => correr(
    cmd,
    argsPregunta(modelo, op, sistema),
    { timeout: op.timeout ?? 300_000, signal: op.signal, entrada: entradaClaude(prompt, op), cuenta },
  ).then((texto) => {
    // Un límite alcanzado a veces llega como respuesta con is_error, no como fallo del programa.
    const ultima = op.imagenes?.length ? texto.trim().split("\n").at(-1)! : texto;
    try {
      const d = JSON.parse(ultima) as { result?: string; is_error?: boolean };
      if (d.is_error) throw new Error((d.result || "respuesta vacía").slice(0, 300));
    } catch (e) {
      if (e instanceof SyntaxError) return texto;
      throw e;
    }
    return texto;
  }));
  // Con imágenes, Claude emite un evento por línea y cierra con el resultado.
  const resultado = op.imagenes?.length ? salida.trim().split("\n").at(-1)! : salida;
  const d = JSON.parse(resultado) as { result?: string; is_error?: boolean; usage?: unknown };
  const tokens = tokensDeUso(d.usage, true);
  anotarUso("claude", modelo, { tokens: tokens && sinLecturasDeCache(tokens), fallo: d.is_error });
  if (d.is_error || !d.result?.trim()) throw new Error((d.result || "respuesta vacía").slice(0, 200));
  return d.result;
}
