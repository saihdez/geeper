/**
 * Escribir con la suscripción de ChatGPT de la persona, a través del Codex CLI oficial de OpenAI que ella
 * tiene instalado y con la sesión de ChatGPT iniciada (`codex login`). Igual que con Claude (DECISIONES §49 y
 * §57): Geeper no ofrece su propio inicio de sesión ni lee ni guarda credenciales. Sólo se usa si la persona
 * lo elige en el selector. `GEEPER_CHATGPT=0` lo apaga.
 */
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Lo que se puede elegir. «auto» usa el modelo que la persona tenga puesto en Codex; los otros dos cambian
 * cuánto piensa. Los nombres de modelo cambian seguido, así que no se fijan aquí: quien quiera uno concreto
 * lo pone en `GEEPER_CHATGPT_MODELOS` (separados por coma) y aparece en la lista.
 */
export const MODELOS_CHATGPT_TEXTO = [
  { valor: "auto", nombre: "ChatGPT" },
  { valor: "rapido", nombre: "ChatGPT rápido" },
  { valor: "pensar", nombre: "ChatGPT pensando más" },
] as const;

const NOMBRE_MODELO = /^[\w][\w.-]{0,60}$/;

/** Los modelos concretos que la persona agregó con `GEEPER_CHATGPT_MODELOS`. */
export function modelosChatgptExtra(): string[] {
  return (process.env.GEEPER_CHATGPT_MODELOS ?? "").split(",").map((m) => m.trim()).filter((m) => NOMBRE_MODELO.test(m));
}

export function modeloChatgptValido(valor: string): boolean {
  return MODELOS_CHATGPT_TEXTO.some((m) => m.valor === valor) || modelosChatgptExtra().includes(valor);
}

function programa(): string | null {
  const fijado = process.env.GEEPER_CHATGPT;
  if (fijado === "0") return null;
  // En las pruebas nunca se llama al Codex real (gastaría la suscripción).
  return fijado || (process.env.VITEST ? null : "codex");
}

/** Sin claves de API: así nunca cobra por uso, sólo cuenta contra la suscripción. */
function entorno(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env.OPENAI_API_KEY;
  delete env.CODEX_API_KEY;
  delete env.OPENAI_BASE_URL;
  return env;
}

function correr(
  cmd: string,
  args: string[],
  op: { timeout: number; cwd: string; signal?: AbortSignal; entrada?: string },
): Promise<{ salida: string; err: string }> {
  return new Promise((ok, mal) => {
    const hijo = execFile(cmd, args, { cwd: op.cwd, env: entorno(), timeout: op.timeout, signal: op.signal, maxBuffer: 16 * 1024 * 1024, windowsHide: true }, (e, salida, err) =>
      e ? mal(new Error((err || salida || e.message).trim().split("\n").slice(-3).join(" ").slice(0, 300))) : ok({ salida, err }),
    );
    hijo.stdin?.on("error", () => {});
    hijo.stdin?.end(op.entrada ?? "");
  });
}

let sesion: { hasta: number; hay: boolean } | null = null;

/** ¿Hay un Codex con la sesión de ChatGPT iniciada (no con una clave de API)? */
export async function haySuscripcionChatgpt(): Promise<boolean> {
  const cmd = programa();
  if (!cmd) return false;
  if (sesion && sesion.hasta > Date.now()) return sesion.hay;
  const hay = await correr(cmd, ["login", "status"], { timeout: 15_000, cwd: os.tmpdir() }).then(
    ({ salida, err }) => /chatgpt/i.test(`${salida}\n${err}`) && !/not logged in/i.test(`${salida}\n${err}`),
  ).catch(() => false);
  sesion = { hasta: Date.now() + 60_000, hay };
  return hay;
}

/** Los argumentos de `codex exec` para sólo escribir (pura; se prueba aparte). */
export function argumentosCodex(modelo: string, archivoRespuesta: string): string[] {
  const esfuerzo = modelo === "rapido" ? "low" : modelo === "pensar" ? "high" : null;
  const concreto = !esfuerzo && modelo !== "auto" && NOMBRE_MODELO.test(modelo) ? modelo : null;
  return [
    "exec",
    // Sin poder escribir ni conectarse a nada, desde una carpeta vacía y sin los conectores de la persona.
    "--sandbox", "read-only",
    "--skip-git-repo-check",
    "--color", "never",
    "-c", "mcp_servers={}",
    ...(esfuerzo ? ["-c", `model_reasoning_effort="${esfuerzo}"`] : []),
    ...(concreto ? ["--model", concreto] : []),
    "--output-last-message", archivoRespuesta,
    "-",
  ];
}

export async function preguntarChatgpt(
  prompt: string,
  modelo: string,
  op: { sistema?: string; json?: boolean; timeout?: number; signal?: AbortSignal } = {},
): Promise<string> {
  const cmd = programa();
  if (!cmd) throw new Error("Codex no está disponible.");
  const sistema = [op.sistema, op.json === false ? "" : "Responde sólo con el JSON pedido, sin texto alrededor."].filter(Boolean).join("\n\n");
  const pedido = [
    "Sólo escribe la respuesta: no ejecutes comandos ni leas archivos.",
    sistema,
    prompt,
  ].filter(Boolean).join("\n\n");
  // Una carpeta vacía por pedido: no hay nada que leer y ahí queda la respuesta.
  const dir = mkdtempSync(path.join(os.tmpdir(), "geeper-codex-"));
  try {
    const archivo = path.join(dir, "respuesta.txt");
    await correr(cmd, argumentosCodex(modelo, archivo), { timeout: op.timeout ?? 300_000, signal: op.signal, entrada: pedido, cwd: dir });
    const texto = (() => {
      try {
        return readFileSync(archivo, "utf8").trim();
      } catch {
        return "";
      }
    })();
    if (!texto) throw new Error("respuesta vacía");
    return texto;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
