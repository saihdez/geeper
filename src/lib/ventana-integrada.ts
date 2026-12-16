/**
 * Abrir un programa instalado (ArtCraft, Avnac Studio, Craft Anything, AniCraft y cualquier app de escritorio
 * que se sume) **dentro de Geeper** en vez de en su propia ventana.
 *
 * Cómo: en Linux, los programas hechos con GTK (todos los que usan WebKitGTK: Tauri y Wails) pueden dibujar
 * su ventana como una página web con Broadway, el modo de GTK para el navegador. Geeper arranca un
 * `broadwayd` sólo para ese programa, escuchando sólo en 127.0.0.1, y la pantalla de la app lo muestra en
 * un marco. No usa la tarjeta de video. Probado con Avnac Studio 0.4.1 (dibuja y responde a los clics).
 *
 * El programa se lanza recién cuando la página ya se conectó a su Broadway: así GTK conoce el tamaño del
 * marco y la ventana (maximizada) lo llena y lo sigue al cambiar. Lanzado antes, a veces se queda en 600×600.
 *
 * Si no se puede (Windows, macOS, sin broadwayd o un programa que no es GTK), o si la persona eligió
 * «En su propia ventana» en Configuración → Apps, se abre como siempre: en su propia ventana.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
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
  /** null mientras espera que la página se conecte. */
  app: ChildProcess | null;
  cerrada: boolean;
}

/** Un programa integrado: su vista y el proceso, que llega cuando la página se conecta. */
export interface Lanzamiento {
  puerto: number;
  proceso: Promise<ChildProcess | null>;
}

/** Pantallas :40 a :79 de Broadway: lejos de las de WSLg (:0) y de pruebas a mano. */
const PRIMERA_PANTALLA = 40;
const MAX_PANTALLAS = 40;
/** Lo que tarda broadwayd en escuchar; si no, se abre en su propia ventana. */
const ESPERA_BROADWAY_MS = 5000;
/** Si nadie abre la vista en este tiempo, el programa se lanza igual (y se ve al entrar). */
const ESPERA_PAGINA_MS = 30_000;
/** Margen tras conectarse la página, para que le diga a Broadway su tamaño. */
const MARGEN_PAGINA_MS = 500;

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

/**
 * Si en una tabla de /proc/net/tcp (o tcp6) hay una conexión establecida al puerto local (función pura).
 * Columnas: `sl local_address rem_address st …`, con el puerto en hexadecimal y `01` = ESTABLISHED.
 */
export function hayConexion(tabla: string, puerto: number): boolean {
  const hex = puerto.toString(16).toUpperCase().padStart(4, "0");
  return tabla.split("\n").slice(1).some((linea) => {
    const c = linea.trim().split(/\s+/);
    return c.length > 3 && c[1]?.split(":")[1] === hex && c[3] === "01";
  });
}

function conectado(puerto: number): boolean {
  for (const f of ["/proc/net/tcp", "/proc/net/tcp6"]) {
    try {
      if (hayConexion(readFileSync(f, "utf8"), puerto)) return true;
    } catch {
      // Sin /proc (no debería pasar en Linux): se sigue con el otro o se espera el plazo.
    }
  }
  return false;
}

async function esperarPagina(i: Integrada): Promise<void> {
  const hasta = Date.now() + ESPERA_PAGINA_MS;
  while (Date.now() < hasta && !i.cerrada && !conectado(i.puerto)) await new Promise((r) => setTimeout(r, 200));
  await new Promise((r) => setTimeout(r, MARGEN_PAGINA_MS));
}

async function esperarPuerto(puerto: number, ms: number): Promise<boolean> {
  const hasta = Date.now() + ms;
  while (Date.now() < hasta) {
    if (await escucha(puerto)) return true;
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

/**
 * El archivo que deja Broadway mientras usa la pantalla `n` (broadwayd :47 escucha en «broadway48.socket»).
 * Sirve para no pisar uno que quedó abierto de un Geeper anterior: ése no está en `abiertas`.
 */
export const socketBroadway = (n: number, dir = process.env.XDG_RUNTIME_DIR ?? `/run/user/${process.getuid?.() ?? 1000}`) =>
  path.join(dir, `broadway${n + 1}.socket`);

/** La primera pantalla que no usa este Geeper ni otro Broadway, salvo las de `saltar`. */
function pantallaLibre(saltar: ReadonlySet<number> = new Set()): number {
  const usadas = new Set([...abiertas.values()].map((a) => a.pantalla));
  for (let n = PRIMERA_PANTALLA; n < PRIMERA_PANTALLA + MAX_PANTALLAS; n++) {
    if (!usadas.has(n) && !saltar.has(n) && !existsSync(socketBroadway(n))) return n;
  }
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
 * Arranca un Broadway para `id` y devuelve el puerto de la vista enseguida; el programa se lanza con
 * `lanzar(env)` (el entorno ya preparado para dibujar ahí) cuando la página se conecta. null si Broadway no
 * arrancó (entonces no lanza nada). Si ya había uno integrado con ese id, lo cierra antes.
 */
export async function lanzarIntegrado(id: string, lanzar: (env: NodeJS.ProcessEnv) => ChildProcess, base: NodeJS.ProcessEnv = process.env): Promise<Lanzamiento | null> {
  const bin = broadwayd();
  if (!bin) return null;
  cerrarIntegrada(id);
  // Si una pantalla no arranca (otro programa la tomó entre medio), se prueba la siguiente.
  const fallidas = new Set<number>();
  let arranque: { pantalla: number; puerto: number; broadway: ChildProcess } | null = null;
  for (let intento = 0; intento < 3 && !arranque; intento++) {
    const pantalla = pantallaLibre(fallidas);
    const puerto = await puertoLibre();
    const proc = spawn(bin, [`:${pantalla}`, "--address", "127.0.0.1", "--port", String(puerto)], { stdio: "ignore", detached: true, windowsHide: true });
    proc.on("error", () => {});
    proc.unref();
    if (await esperarPuerto(puerto, ESPERA_BROADWAY_MS)) arranque = { pantalla, puerto, broadway: proc };
    else {
      proc.kill();
      fallidas.add(pantalla);
    }
  }
  if (!arranque) return null;
  const { pantalla, puerto, broadway } = arranque;
  const integrada: Integrada = { puerto, pantalla, broadway, app: null, cerrada: false };
  abiertas.set(id, integrada);
  broadway.once("exit", () => {
    integrada.cerrada = true;
    if (abiertas.get(id) === integrada) abiertas.delete(id);
  });
  const proceso = esperarPagina(integrada).then(() => {
    if (integrada.cerrada) return null;
    const app = lanzar(entornoBroadway(base, pantalla));
    integrada.app = app;
    // Al cerrar el programa se apaga su Broadway: no queda nada escuchando.
    app.once("exit", () => {
      integrada.cerrada = true;
      if (abiertas.get(id) === integrada) abiertas.delete(id);
      broadway.kill();
    });
    return app;
  });
  return { puerto, proceso };
}

async function integrar(p: Programa): Promise<Apertura> {
  const l = await lanzarIntegrado(p.id, (env) => {
    const app = spawn(p.ruta, p.args ?? [], { cwd: p.cwd, env, detached: true, stdio: "ignore", windowsHide: true });
    app.on("error", () => {});
    app.unref();
    return app;
  }, p.env ?? process.env);
  if (l === null) {
    enSuVentana(p);
    return { donde: "ventana", motivo: "No se pudo preparar la vista dentro de Geeper: se abrió en su propia ventana." };
  }
  return { donde: "dentro", puerto: l.puerto };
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
  const ya = integradaAbierta(p.id);
  if (ya !== null) return { donde: "dentro", puerto: ya };
  cerrarIntegrada(p.id);
  // Dos pedidos a la vez (la página montada dos veces) esperan la misma apertura.
  const enCurso = abriendo.get(p.id);
  if (enCurso) return enCurso;
  const promesa = integrar(p).finally(() => abriendo.delete(p.id));
  abriendo.set(p.id, promesa);
  return promesa;
}

/** Si el programa está abierto dentro de Geeper (o esperando que se abra su vista), su puerto. */
export function integradaAbierta(id: string): number | null {
  const a = abiertas.get(id);
  return a && !a.cerrada && vivo(a.broadway) && (a.app === null || vivo(a.app)) ? a.puerto : null;
}

/** Cierra el programa integrado y su Broadway. */
export function cerrarIntegrada(id: string): void {
  const a = abiertas.get(id);
  if (!a) return;
  abiertas.delete(id);
  a.cerrada = true;
  a.app?.kill();
  a.broadway.kill();
}
