/**
 * Iniciar sesión en Claude (Claude Code) o en ChatGPT (Codex) desde Geeper, para usar los modelos de la
 * suscripción. Geeper sólo arranca el inicio de sesión del propio programa y muestra su página; la cuenta
 * y sus claves se quedan en ~/.claude y ~/.codex, donde las guarda cada programa.
 */
import { spawn, type ChildProcess } from "node:child_process";
import os from "node:os";
import { entornoCodex, haySuscripcionChatgpt, olvidarSesionChatgpt, rutaCodex } from "./chatgpt-texto";
import { haySuscripcionClaude, olvidarSesionClaude } from "./claude-texto";
import { correr } from "./proceso";

export type Cuenta = "claude" | "chatgpt";
export const CUENTAS: readonly Cuenta[] = ["claude", "chatgpt"];

interface Entrada { hijo: ChildProcess; salida: string; url: string | null; termino: boolean; codigoSalida: number | null; reloj: NodeJS.Timeout }
export interface EstadoCuenta {
  instalado: boolean;
  sesion: boolean;
  /** Mientras se inicia sesión: la página para entrar y si el programa espera que se pegue un código. */
  entrando?: { url: string | null; pideCodigo: boolean; error?: string };
}

const MAXIMO = 10 * 60_000;
const almacen = globalThis as typeof globalThis & { __geeperCuentasIa?: Map<Cuenta, Entrada> };
const entradas = (almacen.__geeperCuentasIa ??= new Map());

/** La primera dirección https de lo que imprime el programa, sin colores de terminal (pura). */
export function urlDeSalida(texto: string): string | null {
  const limpio = texto.replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "");
  return limpio.match(/https:\/\/[^\s"'<>)]+/)?.[0] ?? null;
}

/** ¿El programa pide pegar un código de la página? (pura) */
export const pideCodigo = (texto: string) => /paste|pega|enter (the )?code|authorization code/i.test(texto);

function comando(cuenta: Cuenta): { cmd: string; args: string[]; env: NodeJS.ProcessEnv } | null {
  if (cuenta === "chatgpt") {
    const cmd = rutaCodex();
    return cmd ? { cmd, args: ["login"], env: { ...entornoCodex(cmd), BROWSER: "true" } } : null;
  }
  if (process.env.GEEPER_CLAUDE === "0" || process.env.VITEST) return null;
  const env: NodeJS.ProcessEnv = { ...process.env, BROWSER: "true" };
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  return { cmd: process.env.GEEPER_CLAUDE || "claude", args: ["auth", "login", "--claudeai"], env };
}

async function instalado(cuenta: Cuenta): Promise<boolean> {
  const c = comando(cuenta);
  if (!c) return false;
  const r = await correr(c.cmd, ["--version"], { permitirFallo: true, timeout: 20_000, signal: null }).catch(() => null);
  return r?.codigo === 0;
}

function olvidar(cuenta: Cuenta) {
  if (cuenta === "claude") olvidarSesionClaude();
  else olvidarSesionChatgpt();
}

export async function estadoCuenta(cuenta: Cuenta): Promise<EstadoCuenta> {
  const e = entradas.get(cuenta);
  const [hay, sesion] = await Promise.all([instalado(cuenta), cuenta === "claude" ? haySuscripcionClaude() : haySuscripcionChatgpt()]);
  if (!e) return { instalado: hay, sesion };
  if (e.termino) {
    entradas.delete(cuenta);
    if (e.codigoSalida !== 0 && !sesion) return { instalado: hay, sesion, entrando: { url: null, pideCodigo: false, error: "No se completó el inicio de sesión. Prueba otra vez." } };
    return { instalado: hay, sesion };
  }
  return { instalado: hay, sesion, entrando: { url: e.url, pideCodigo: pideCodigo(e.salida) } };
}

/** Arranca el inicio de sesión y espera (hasta 20 s) a que el programa dé la página para entrar. */
export async function entrar(cuenta: Cuenta): Promise<{ url: string | null }> {
  const previa = entradas.get(cuenta);
  if (previa && !previa.termino) return { url: previa.url };
  const c = comando(cuenta);
  if (!c) throw new Error(cuenta === "claude" ? "Falta Claude Code en esta computadora." : "Falta Codex en esta computadora.");
  const hijo = spawn(c.cmd, c.args, { cwd: os.tmpdir(), env: c.env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  const e: Entrada = { hijo, salida: "", url: null, termino: false, codigoSalida: null, reloj: setTimeout(() => hijo.kill(), MAXIMO) };
  entradas.set(cuenta, e);
  const leer = (b: Buffer) => {
    e.salida = (e.salida + b.toString("utf8")).slice(-8000);
    e.url ??= urlDeSalida(e.salida);
  };
  hijo.stdout?.on("data", leer);
  hijo.stderr?.on("data", leer);
  hijo.stdin?.on("error", () => {});
  hijo.on("error", () => { e.termino = true; });
  hijo.on("close", (codigo) => {
    clearTimeout(e.reloj);
    e.termino = true;
    e.codigoSalida = codigo;
    olvidar(cuenta);
  });
  for (let i = 0; i < 40 && !e.url && !e.termino; i++) await new Promise((r) => setTimeout(r, 500));
  return { url: e.url };
}

/** Si el programa pidió pegar el código que muestra la página, se lo pasa. */
export function mandarCodigo(cuenta: Cuenta, codigo: string): void {
  const e = entradas.get(cuenta);
  if (!e || e.termino) throw new Error("No hay un inicio de sesión en curso.");
  e.hijo.stdin?.write(`${codigo.trim()}\n`);
}

export function cancelar(cuenta: Cuenta): void {
  const e = entradas.get(cuenta);
  if (e && !e.termino) e.hijo.kill();
  entradas.delete(cuenta);
}
