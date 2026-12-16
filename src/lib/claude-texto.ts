/**
 * Escribir con la suscripción de Claude de la persona, a través del Claude Code oficial que ella tiene
 * instalado y con la sesión iniciada. Geeper no pide, lee ni guarda credenciales de Claude: Anthropic no
 * permite que otra app ofrezca el inicio de sesión de claude.ai (DECISIONES §49). Sólo se usa si la persona
 * lo elige en el selector. `GEEPER_CLAUDE=0` lo apaga.
 */
import { entradaClaude, opcionesClaude, type Contexto } from "./shady/contexto";
import { execFile } from "node:child_process";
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
  return fijado || (process.env.VITEST ? null : "claude");
}

/** Sin claves de API: así nunca cobra por uso, sólo cuenta contra la suscripción. */
function entorno(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  return env;
}

function correr(cmd: string, args: string[], op: { timeout: number; signal?: AbortSignal; entrada?: string }): Promise<string> {
  return new Promise((ok, mal) => {
    // Desde la carpeta temporal: que no lea las instrucciones de ningún proyecto.
    const hijo = execFile(cmd, args, { cwd: os.tmpdir(), env: entorno(), timeout: op.timeout, signal: op.signal, maxBuffer: 16 * 1024 * 1024, windowsHide: true }, (e, salida, err) =>
      e ? mal(new Error((salida || err || e.message).trim().slice(0, 300))) : ok(salida),
    );
    hijo.stdin?.on("error", () => {});
    hijo.stdin?.end(op.entrada ?? "");
  });
}

let sesion: { hasta: number; hay: boolean } | null = null;
/** Tras iniciar sesión: que la próxima consulta vuelva a mirar. */
export function olvidarSesionClaude(): void {
  sesion = null;
}

/** ¿Hay un Claude Code con la sesión de una suscripción iniciada? */
export async function haySuscripcionClaude(): Promise<boolean> {
  const cmd = programa();
  if (!cmd) return false;
  if (sesion && sesion.hasta > Date.now()) return sesion.hay;
  const hay = await correr(cmd, ["auth", "status"], { timeout: 15_000 }).then(
    (s) => {
      const d = JSON.parse(s) as { loggedIn?: boolean; authMethod?: string };
      return d.loggedIn === true && d.authMethod === "claude.ai";
    },
  ).catch(() => false);
  sesion = { hasta: Date.now() + 60_000, hay };
  return hay;
}

export async function preguntarClaude(
  prompt: string,
  modelo: string,
  op: Contexto & { sistema?: string; json?: boolean; timeout?: number; signal?: AbortSignal } = {},
): Promise<string> {
  const cmd = programa();
  if (!cmd) throw new Error("Claude Code no está disponible.");
  const sistema = [op.sistema, op.json === false ? "" : "Responde sólo con el JSON pedido, sin texto alrededor."].filter(Boolean).join("\n\n");
  const salida = await correr(
    cmd,
    // Sólo escribe: sin herramientas, sin conectores y sin la configuración ni la memoria de la persona.
    ["-p", "--model", modelo, ...opcionesClaude(op), "--output-format", ...(op.imagenes?.length ? ["stream-json", "--verbose"] : ["json"]), "--tools", "", "--safe-mode", "--strict-mcp-config", "--no-session-persistence",
      ...(sistema ? ["--system-prompt", sistema] : [])],
    { timeout: op.timeout ?? 300_000, signal: op.signal, entrada: entradaClaude(prompt, op) },
  );
  // Con imágenes, Claude emite un evento por línea y cierra con el resultado.
  const resultado = op.imagenes?.length ? salida.trim().split("\n").at(-1)! : salida;
  const d = JSON.parse(resultado) as { result?: string; is_error?: boolean };
  if (d.is_error || !d.result?.trim()) throw new Error((d.result || "respuesta vacía").slice(0, 200));
  return d.result;
}
