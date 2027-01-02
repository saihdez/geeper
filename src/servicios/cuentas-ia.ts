/**
 * Iniciar sesión en Claude (Claude Code) o en ChatGPT (Codex) desde Geeper, para usar los modelos de la
 * suscripción. Geeper sólo arranca el inicio de sesión del propio programa y muestra su página; la sesión
 * la guarda cada programa en la carpeta de esa cuenta (src/servicios/cuentas-lista.ts). Se pueden tener varias.
 */
import { spawn, type ChildProcess } from "node:child_process";
import os from "node:os";
import { entornoCodex, olvidarSesionChatgpt, rutaCodex, sesionChatgpt } from "./chatgpt-texto";
import { infoClaude, olvidarSesionClaude, sesionClaude } from "./claude-texto";
import { cambiarNombre, crearCuenta, elegir, entornoDeCuenta, leerLista, quitarCuenta, TERMINAL, visibles, volverTerminal, type TipoCuenta } from "./cuentas-lista";

export { cambiarNombre, elegir, volverTerminal };
import { correr } from "@/lib/proceso";
import { estadoInstalacion, instalarPrograma } from "@/lib/instalar-programa";
import { comoAbrir, programaClaude } from "@/lib/programa-windows";
import { olvidarUso, usoChatgpt } from "./uso-cuentas";

export type Cuenta = TipoCuenta;
export const CUENTAS: readonly Cuenta[] = ["claude", "chatgpt"];

interface Entrada { id: string; nueva: boolean; hijo: ChildProcess; salida: string; url: string | null; termino: boolean; codigoSalida: number | null; reloj: NodeJS.Timeout }
export interface UnaCuenta { id: string; nombre: string | null; terminal: boolean; sesion: boolean; correo: string | null }
export interface EstadoCuenta {
  instalado: boolean;
  /** Hay al menos una cuenta con la sesión iniciada. */
  sesion: boolean;
  cuentas: UnaCuenta[];
  /** La que se usa primero, y si salta a otra cuando se queda sin uso. */
  usar: string;
  saltar: boolean;
  /** «De la terminal» está quitada de Geeper (se puede volver a mostrar). */
  sinTerminal: boolean;
  /** Mientras Geeper instala el programa (Claude Code o Codex): cuánto lleva, o por qué falló. */
  instalando?: { pct: number; error?: string };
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

function comando(cuenta: Cuenta, id = TERMINAL, args?: string[]): { cmd: string; args: string[]; env: NodeJS.ProcessEnv } | null {
  const de = entornoDeCuenta(cuenta, id);
  if (cuenta === "chatgpt") {
    const cmd = rutaCodex();
    return cmd ? comoAbrir(cmd, args ?? ["login"], { ...entornoCodex(cmd, de), BROWSER: "true" }) : null;
  }
  if (process.env.GEEPER_CLAUDE === "0" || process.env.VITEST) return null;
  const env: NodeJS.ProcessEnv = { ...process.env, ...de, BROWSER: "true" };
  delete env.ANTHROPIC_API_KEY;
  delete env.ANTHROPIC_AUTH_TOKEN;
  return comoAbrir(programaClaude(), args ?? ["auth", "login", "--claudeai"], env);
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

const sesionDe = (cuenta: Cuenta, id: string) => (cuenta === "claude" ? sesionClaude(id) : sesionChatgpt(id));

/**
 * Las cuentas que repiten una ya conectada (mismo correo; por ejemplo, entrar desde Geeper con la misma cuenta
 * que la terminal): se queda la primera, con «De la terminal» antes que las agregadas, y se quitan las demás (pura).
 */
export function cuentasRepetidas(cuentas: { id: string; terminal: boolean; sesion: boolean; correo: string | null }[]): string[] {
  const vistos = new Set<string>();
  const repetidas: string[] = [];
  for (const c of [...cuentas].sort((a, b) => Number(b.terminal) - Number(a.terminal))) {
    const correo = c.sesion ? c.correo?.trim().toLowerCase() : null;
    if (!correo) continue;
    if (vistos.has(correo) && !c.terminal) repetidas.push(c.id);
    vistos.add(correo);
  }
  return repetidas;
}

const programaDe = (cuenta: Cuenta) => (cuenta === "claude" ? "claude" : "codex");

/** Instala Claude Code o Codex en esta computadora (para quien no los tiene), en segundo plano. */
export function instalar(cuenta: Cuenta): void {
  instalarPrograma(programaDe(cuenta));
}

export async function estadoCuenta(cuenta: Cuenta): Promise<EstadoCuenta> {
  const e = entradas.get(cuenta);
  let error: string | undefined;
  if (e?.termino) {
    entradas.delete(cuenta);
    // Una cuenta nueva que no llegó a entrar no queda en la lista.
    if (!(await sesionDe(cuenta, e.id))) {
      if (e.nueva) quitarCuenta(cuenta, e.id);
      // Claude Code termina «bien» (código 0) aunque rechace el código pegado: se mira lo que dijo.
      error = /wasn't accepted|invalid.*code|expired|Couldn't log in/i.test(e.salida)
        ? "Ese código no sirvió: puede estar incompleto o ser de un intento anterior. Toca «Agregar otra cuenta», abre la página otra vez y pega el código completo."
        : "No se completó el inicio de sesión. Prueba otra vez.";
    }
  }
  const d = leerLista()[cuenta];
  const lista = visibles(d).filter((c) => !(e && !e.termino && e.nueva && c.id === e.id));
  // Codex da el correo en el mismo pedido que el uso (se guarda un minuto).
  const info = (id: string) => (cuenta === "claude" ? infoClaude(id) : sesionChatgpt(id).then(async (hay) => ({ hay, correo: hay ? ((await usoChatgpt(id)).correo ?? null) : null })));
  const [hay, datos] = await Promise.all([instalado(cuenta), Promise.all(lista.map((c) => info(c.id)))]);
  const todas = lista.map((c, i) => ({ ...c, sesion: datos[i]!.hay, correo: datos[i]!.correo }));
  // Entrar otra vez con una cuenta que ya estaba no la duplica: se junta con la que ya había.
  const repetidas = cuentasRepetidas(todas);
  for (const id of repetidas) quitarCuenta(cuenta, id);
  const cuentas = todas.filter((c) => !repetidas.includes(c.id));
  const instalando = estadoInstalacion(programaDe(cuenta)) ?? undefined;
  const base = { instalado: hay, sesion: cuentas.some((c) => c.sesion), cuentas, usar: repetidas.length ? leerLista()[cuenta].usar : d.usar, saltar: d.saltar, sinTerminal: d.sinTerminal, ...(instalando ? { instalando } : {}) };
  if (error) return { ...base, entrando: { url: null, pideCodigo: false, error } };
  if (!e || e.termino) return base;
  return { ...base, entrando: { url: e.url, pideCodigo: pideCodigo(e.salida) } };
}

/**
 * Arranca el inicio de sesión y espera (hasta 20 s) a que el programa dé la página para entrar. Sin `id`,
 * en una cuenta nueva de Geeper; con `id`, vuelve a entrar en esa (por ejemplo, si se le venció la sesión).
 */
export async function entrar(cuenta: Cuenta, id?: string): Promise<{ url: string | null }> {
  const previa = entradas.get(cuenta);
  if (previa && !previa.termino) return { url: previa.url };
  const c0 = comando(cuenta);
  if (!c0) throw new Error(cuenta === "claude" ? "Falta Claude Code en esta computadora." : "Falta Codex en esta computadora.");
  const nueva = !id;
  const usar = id ?? crearCuenta(cuenta);
  const c = comando(cuenta, usar)!;
  const hijo = spawn(c.cmd, c.args, { cwd: os.tmpdir(), env: c.env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  const e: Entrada = { id: usar, nueva, hijo, salida: "", url: null, termino: false, codigoSalida: null, reloj: setTimeout(() => hijo.kill(), MAXIMO) };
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
    olvidarUso(cuenta, usar);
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
  if (e?.nueva) quitarCuenta(cuenta, e.id);
  entradas.delete(cuenta);
}

/**
 * Quita una cuenta de Geeper. La de la terminal sólo deja de usarse aquí (la terminal sigue con su sesión);
 * las de Geeper cierran su sesión y se borran.
 */
export async function desconectar(cuenta: Cuenta, id: string): Promise<void> {
  if (id !== TERMINAL) {
    const c = comando(cuenta, id, cuenta === "claude" ? ["auth", "logout"] : ["logout"]);
    if (c) await correr(c.cmd, c.args, { env: c.env as Record<string, string>, permitirFallo: true, timeout: 30_000, signal: null }).catch(() => null);
  }
  quitarCuenta(cuenta, id);
  olvidar(cuenta);
}
