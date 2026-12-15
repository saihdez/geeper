/**
 * Abrir un programa instalado (ArtCraft, Avnac Studio, Craft Anything, AniCraft y cualquier app de escritorio
 * que se sume) **dentro de Geeper** en vez de en su propia ventana.
 *
 * Cómo: en Linux, los programas hechos con GTK (todos los que usan WebKitGTK: Tauri y Wails) pueden dibujar
 * su ventana como una página web con Broadway, el modo de GTK para el navegador. Geeper arranca un
 * `broadwayd` sólo para ese programa, escuchando sólo en 127.0.0.1, y la pantalla de la app lo muestra en
 * un marco. No usa la tarjeta de video. Probado con Avnac Studio 0.4.1 (dibuja y responde a los clics).
 *
 * Si no se puede (Windows, macOS, sin broadwayd o un programa que no es GTK), o si la persona eligió
 * «En su propia ventana» en Configuración → Apps, se abre como siempre: en su propia ventana.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { SISTEMA } from "./plataforma";

export type Donde = "dentro" | "ventana";

export interface Programa {
  /** Id estable de la app («avnac», «artcraft», «craft-anything»…): una sola copia integrada por id. */
  id: string;
  ruta: string;
  args?: string[];
  cwd: string;
  env?: NodeJS.ProcessEnv;
}

export type Apertura = { donde: "dentro"; puerto: number } | { donde: "ventana"; motivo?: string };

interface Integrada {
  puerto: number;
  pantalla: number;
  broadway: ChildProcess;
  app: ChildProcess;
}

/** Pantallas :40 a :79 de Broadway: lejos de las de WSLg (:0) y de pruebas a mano. */
const PRIMERA_PANTALLA = 40;
const MAX_PANTALLAS = 40;
/** Lo que tarda broadwayd en escuchar; si no, se abre en su propia ventana. */
const ESPERA_BROADWAY_MS = 5000;

const g = globalThis as unknown as { __ventanasIntegradas?: Map<string, Integrada>; __abriendoIntegradas?: Map<string, Promise<Apertura>> };
const abiertas = (g.__ventanasIntegradas ??= new Map());
const abriendo = (g.__abriendoIntegradas ??= new Map());

const vivo = (p: ChildProcess) => p.exitCode === null && p.signalCode === null && !p.killed;

let broadwaydCache: string | null | undefined;
/** La ruta de broadwayd (GTK 3), o null si no está. */
export function broadwayd(): string | null {
  if (broadwaydCache !== undefined) return broadwaydCache;
  broadwaydCache = null;
  if (SISTEMA !== "linux") return null;
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    const p = path.join(dir, "broadwayd");
    if (dir && existsSync(p)) return (broadwaydCache = p);
  }
  return null;
}

/** Si en esta computadora se pueden abrir programas dentro de Geeper. */
export const sePuedeIntegrar = () => broadwayd() !== null;

/** Por qué no se puede, en palabras para la persona (o null si se puede). */
export function motivoSinIntegrar(): string | null {
  if (SISTEMA !== "linux") return "En esta computadora los programas instalados se abren en su propia ventana.";
  if (!broadwayd()) return "Para verlos dentro de Geeper falta una pieza de GTK. Pídele a quien administra el equipo que corra esto una vez: sudo apt install libgtk-3-bin";
  return null;
}

function puertoLibre(): Promise<number> {
  return new Promise((ok, mal) => {
    const s = net.createServer();
    s.once("error", mal);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as net.AddressInfo;
      s.close(() => ok(port));
    });
  });
}

function escucha(puerto: number): Promise<boolean> {
  return new Promise((ok) => {
    const c = net.connect({ host: "127.0.0.1", port: puerto });
    c.once("connect", () => (c.destroy(), ok(true)));
    c.once("error", () => ok(false));
  });
}

async function esperarPuerto(puerto: number, ms: number): Promise<boolean> {
  const hasta = Date.now() + ms;
  while (Date.now() < hasta) {
    if (await escucha(puerto)) return true;
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

function pantallaLibre(): number {
  const usadas = new Set([...abiertas.values()].map((a) => a.pantalla));
  for (let n = PRIMERA_PANTALLA; n < PRIMERA_PANTALLA + MAX_PANTALLAS; n++) if (!usadas.has(n)) return n;
  throw new Error("Hay demasiados programas abiertos dentro de Geeper. Cierra alguno y vuelve a intentar.");
}

/**
 * Las variables para que el programa dibuje en Broadway (función pura). Sin DISPLAY ni WAYLAND_DISPLAY:
 * si no, GTK abre igual su ventana en el escritorio. WebKitGTK sin composición ni DMA-BUF: con Broadway
 * dibuja por software.
 */
export function entornoBroadway(base: NodeJS.ProcessEnv, pantalla: number): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base, GDK_BACKEND: "broadway", BROADWAY_DISPLAY: `:${pantalla}`, WEBKIT_DISABLE_COMPOSITING_MODE: "1", WEBKIT_DISABLE_DMABUF_RENDERER: "1" };
  delete env.DISPLAY;
  delete env.WAYLAND_DISPLAY;
  return env;
}

/** En su propia ventana, sin atarlo a Geeper (sigue abierto si Geeper se cierra). */
function enSuVentana(p: Programa): void {
  const hijo = spawn(p.ruta, p.args ?? [], { cwd: p.cwd, env: p.env ?? process.env, detached: true, stdio: "ignore", windowsHide: false });
  hijo.on("error", () => {});
  hijo.unref();
}

/**
 * Arranca un Broadway para `id` y lanza el programa con `lanzar(env)` (el entorno ya preparado para dibujar
 * ahí). Devuelve el puerto de la vista, o null si Broadway no arrancó (entonces no lanza nada). Si ya había
 * uno integrado con ese id, lo cierra antes.
 */
export async function lanzarIntegrado(id: string, lanzar: (env: NodeJS.ProcessEnv) => ChildProcess, base: NodeJS.ProcessEnv = process.env): Promise<number | null> {
  const bin = broadwayd();
  if (!bin) return null;
  cerrarIntegrada(id);
  const pantalla = pantallaLibre();
  const puerto = await puertoLibre();
  const broadway = spawn(bin, [`:${pantalla}`, "--address", "127.0.0.1", "--port", String(puerto)], { stdio: "ignore", detached: true, windowsHide: true });
  broadway.on("error", () => {});
  broadway.unref();
  if (!(await esperarPuerto(puerto, ESPERA_BROADWAY_MS))) {
    broadway.kill();
    return null;
  }
  const app = lanzar(entornoBroadway(base, pantalla));
  const integrada: Integrada = { puerto, pantalla, broadway, app };
  abiertas.set(id, integrada);
  // Al cerrar el programa se apaga su Broadway: no queda nada escuchando.
  app.once("exit", () => {
    if (abiertas.get(id) === integrada) abiertas.delete(id);
    broadway.kill();
  });
  return puerto;
}

async function integrar(p: Programa): Promise<Apertura> {
  const puerto = await lanzarIntegrado(p.id, (env) => {
    const app = spawn(p.ruta, p.args ?? [], { cwd: p.cwd, env, detached: true, stdio: "ignore", windowsHide: true });
    app.on("error", () => {});
    app.unref();
    return app;
  }, p.env ?? process.env);
  if (puerto === null) {
    enSuVentana(p);
    return { donde: "ventana", motivo: "No se pudo preparar la vista dentro de Geeper: se abrió en su propia ventana." };
  }
  return { donde: "dentro", puerto };
}

/**
 * Abre el programa donde corresponda. Con `dentro`, si ya está abierto dentro de Geeper devuelve el mismo
 * (no abre otra copia); si no se puede integrar, lo abre en su propia ventana y lo dice en `motivo`.
 */
export async function abrirPrograma(p: Programa, donde: Donde): Promise<Apertura> {
  if (donde === "ventana") {
    enSuVentana(p);
    return { donde: "ventana" };
  }
  const motivo = motivoSinIntegrar();
  if (motivo) {
    enSuVentana(p);
    return { donde: "ventana", motivo };
  }
  const ya = abiertas.get(p.id);
  if (ya && vivo(ya.app) && vivo(ya.broadway)) return { donde: "dentro", puerto: ya.puerto };
  if (ya) cerrarIntegrada(p.id);
  // Dos pedidos a la vez (la página montada dos veces) esperan la misma apertura.
  const enCurso = abriendo.get(p.id);
  if (enCurso) return enCurso;
  const promesa = integrar(p).finally(() => abriendo.delete(p.id));
  abriendo.set(p.id, promesa);
  return promesa;
}

/** Si el programa está abierto dentro de Geeper, su puerto. */
export function integradaAbierta(id: string): number | null {
  const a = abiertas.get(id);
  return a && vivo(a.app) && vivo(a.broadway) ? a.puerto : null;
}

/** Cierra el programa integrado y su Broadway. */
export function cerrarIntegrada(id: string): void {
  const a = abiertas.get(id);
  if (!a) return;
  abiertas.delete(id);
  a.app.kill();
  a.broadway.kill();
}
