/**
 * Abrir un programa instalado (ArtCraft, Avnac Studio, Craft Anything, AniCraft y cualquier app de escritorio
 * que se sume) **dentro de Geeper**, que es lo normal, o en su propia ventana.
 *
 * Dentro (Linux y WSL): cada programa tiene su propia pantalla (pantalla-virtual.ts), que Geeper muestra en un marco.
 * Si no se puede (Windows, macOS o sin las piezas), o si la persona eligió «En su propia ventana» en Configuración →
 * Apps o en las opciones de inicio de la app, se abre en su propia ventana.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { closeSync, existsSync, mkdtempSync, openSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { encenderPantalla, entornoPantalla, hayPantalla, prepararPiezas, type Pantalla } from "./pantalla-virtual";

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
  pantalla: Pantalla;
  app: ChildProcess;
}

/** Un programa integrado: el puerto de su vista y su proceso. */
export interface Lanzamiento {
  puerto: number;
  proceso: ChildProcess;
}

const g = globalThis as unknown as { __programasIntegrados?: Map<string, Integrada>; __abriendoIntegradas?: Map<string, Promise<Apertura>>; __ventanasPropias?: Map<string, ChildProcess> };
const abiertas = (g.__programasIntegrados ??= new Map());
const abriendo = (g.__abriendoIntegradas ??= new Map());
/** Los programas que Geeper abrió en su propia ventana. */
const ventanas = (g.__ventanasPropias ??= new Map());

const vivo = (p: ChildProcess) => p.exitCode === null && p.signalCode === null && !p.killed;

/** Por qué no se puede abrir dentro de Geeper, en palabras para la persona (o null si se puede). */
export function motivoSinIntegrar(): string | null {
  return hayPantalla() ? null : "En esta computadora los programas instalados se abren en su propia ventana.";
}

/** Lo que se espera para saber si el programa se cerró solo al abrir. */
const ESPERA_ARRANQUE_MS = 3000;

/** Por qué se cerró al abrir, en palabras para la persona, a partir de lo que escribió el programa (función pura). */
export function motivoCierre(error: string): string {
  const m = /Library (\S+) could not be loaded|(\S+\.so[.\d]*): cannot open/.exec(error);
  return m ? `El programa no pudo abrir: a esta computadora le falta ${m[1] ?? m[2]}.` : "El programa se cerró al abrir. Vuelve a intentar; si sigue igual, reinstálalo.";
}

/**
 * Lanza el programa y espera un momento. Falla si se cierra con error al arrancar, en vez de decir que se abrió.
 * Los errores van a un archivo y no a una tubería: el programa sigue vivo aunque Geeper se cierre.
 */
async function lanzarVigilado(p: Programa, env: NodeJS.ProcessEnv, alLanzar: (hijo: ChildProcess) => void): Promise<void> {
  const dir = mkdtempSync(path.join(os.tmpdir(), "geeper-programa-"));
  const registro = path.join(dir, "error.log");
  const fd = openSync(registro, "w");
  try {
    const hijo = spawn(p.ruta, p.args ?? [], { cwd: p.cwd, env, detached: true, stdio: ["ignore", "ignore", fd], windowsHide: false });
    closeSync(fd);
    hijo.unref();
    const mal = new Promise<boolean>((ok) => {
      const reloj = setTimeout(() => ok(false), ESPERA_ARRANQUE_MS);
      const fin = (fallo: boolean) => (clearTimeout(reloj), ok(fallo));
      hijo.once("error", () => fin(true));
      hijo.once("exit", (codigo) => fin(codigo !== 0));
    });
    alLanzar(hijo);
    if (await mal) throw new Error(motivoCierre(readFileSync(registro, "utf8")));
  } finally {
    // En Linux el programa puede seguir escribiendo en el archivo ya borrado; en Windows, si está en uso, queda.
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* en uso */
    }
  }
}

/** En su propia ventana, sin atarlo a Geeper (sigue abierto si Geeper se cierra). Si ya está abierta no abre otra copia. */
async function enSuVentana(p: Programa): Promise<{ yaEstaba: boolean }> {
  if (ventanaAbierta(p.id)) return { yaEstaba: true };
  await lanzarVigilado(p, p.env ?? process.env, (hijo) => ventanas.set(p.id, hijo));
  return { yaEstaba: false };
}

/**
 * Enciende una pantalla para `id` y lanza ahí el programa con `lanzar(env)`. null si la pantalla no se pudo
 * preparar (entonces no lanza nada). Si ya había uno integrado con ese id, lo cierra antes.
 */
export async function lanzarIntegrado(id: string, lanzar: (env: NodeJS.ProcessEnv) => ChildProcess, base: NodeJS.ProcessEnv = process.env): Promise<Lanzamiento | null> {
  let pantalla: Pantalla;
  try {
    await prepararPiezas();
    pantalla = await encenderPantalla();
  } catch (e) {
    console.error("[apps] sin pantalla para abrir dentro de Geeper:", e);
    return null;
  }
  cerrarIntegrada(id);
  const app = lanzar(entornoPantalla(base, pantalla.numero));
  const integrada: Integrada = { pantalla, app };
  abiertas.set(id, integrada);
  // Al cerrar el programa se apaga su pantalla, y al revés: no queda nada encendido. Se anota cuál se cerró primero.
  app.once("exit", (codigo, senal) => {
    if (pantalla.viva()) console.info(`[apps] ${id} se cerró (${senal ?? codigo})`);
    pantalla.cerrar();
  });
  app.once("error", () => pantalla.cerrar());
  pantalla.alCerrar(() => {
    if (abiertas.get(id) === integrada) abiertas.delete(id);
    if (!vivo(app)) return;
    console.warn(`[apps] la pantalla de ${id} se apagó con el programa abierto`);
    app.kill();
  });
  return { puerto: pantalla.puerto, proceso: app };
}

async function integrar(p: Programa): Promise<Apertura> {
  let arranque: Promise<void> | null = null;
  // `lanzarVigilado` entrega el proceso enseguida (es síncrono hasta ahí) y sigue mirando si se cae.
  const l = await lanzarIntegrado(p.id, (env) => {
    let hijo!: ChildProcess;
    arranque = lanzarVigilado(p, env, (h) => (hijo = h));
    arranque.catch(() => {});
    return hijo;
  }, p.env ?? process.env);
  if (l === null) {
    await enSuVentana(p);
    return { donde: "ventana", motivo: "No se pudo preparar la vista dentro de Geeper: se abrió en su propia ventana." };
  }
  await arranque;
  return { donde: "dentro", puerto: l.puerto };
}

/**
 * Abre el programa donde corresponda. Con `dentro`, si ya está abierto dentro de Geeper devuelve el mismo
 * (no abre otra copia); si no se puede integrar, lo abre en su propia ventana y lo dice en `motivo`.
 */
export async function abrirPrograma(p: Programa, donde: Donde): Promise<Apertura> {
  if (donde === "dentro") {
    const ya = integradaAbierta(p.id);
    if (ya !== null) return { donde: "dentro", puerto: ya };
  }
  // Dos pedidos a la vez (la página montada dos veces) esperan la misma apertura.
  const enCurso = abriendo.get(p.id);
  if (enCurso) return enCurso;
  const promesa = abrirNuevo(p, donde).finally(() => abriendo.delete(p.id));
  abriendo.set(p.id, promesa);
  return promesa;
}

async function abrirNuevo(p: Programa, donde: Donde): Promise<Apertura> {
  const motivo = donde === "dentro" ? motivoSinIntegrar() : null;
  if (donde === "dentro" && !motivo) {
    return integrar(p);
  }
  const { yaEstaba } = await enSuVentana(p);
  if (yaEstaba) return { donde: "ventana", motivo: "Ya estaba abierto: búscalo en la barra de tareas." };
  return motivo ? { donde: "ventana", motivo } : { donde: "ventana" };
}

/** Si el programa está abierto dentro de Geeper, el puerto de su vista. */
export function integradaAbierta(id: string): number | null {
  return pantallaDe(id)?.puerto ?? null;
}

/** La pantalla del programa abierto dentro de Geeper, o null. */
export function pantallaDe(id: string): Pantalla | null {
  const a = abiertas.get(id);
  return a && a.pantalla.viva() && vivo(a.app) ? a.pantalla : null;
}

/** Si Geeper abrió el programa en su propia ventana y sigue abierto. */
export function ventanaAbierta(id: string): boolean {
  const p = ventanas.get(id);
  return !!p && vivo(p);
}

/** Entorno para dibujar sin la tarjeta de video (Linux): para cuando un programa abre en blanco o se cierra. */
export function entornoCompatible(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const software = "/usr/share/vulkan/icd.d/lvp_icd.json";
  return { ...env, LIBGL_ALWAYS_SOFTWARE: "1", ...(existsSync(software) ? { VK_ICD_FILENAMES: software, VK_DRIVER_FILES: software } : {}) };
}

/** Cierra el programa integrado y su pantalla. */
export function cerrarIntegrada(id: string): void {
  const a = abiertas.get(id);
  if (!a) return;
  abiertas.delete(id);
  a.app.kill();
  a.pantalla.cerrar();
}
