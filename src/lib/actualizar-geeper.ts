/**
 * «Actualizar Geeper»: cuando Geeper corre desde su repo (Geeper en vivo, docs/EN-VIVO.md) y alguien sube
 * cambios a la rama que sigue, se avisa con un botón que trae todo y lo deja andando, sin terminal.
 *
 * Qué hace al actualizar:
 * 1. Junta lo nuevo de la rama remota con lo de aquí (`git merge`, sin reescribir nada). Si choca con
 *    cambios de aquí, lo deshace y lo dice: no deja la carpeta a medias.
 * 2. Si cambiaron las dependencias, corre `pnpm install`.
 * 3. Si cambió algo que sólo se lee al arrancar (dependencias, esquema de la base, el lanzador), reinicia
 *    Geeper en vivo, pero nunca con una tarea en marcha. Si no, la web se recarga sola y el motor se
 *    reinicia solo al quedar libre (scripts/en-vivo.ts).
 *
 * La app de escritorio instalada no pasa por aquí: se actualiza con su propio aviso (escritorio/actualizar.ts).
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { db } from "./db";
import { correr } from "./proceso";
import { ES_WEB } from "./web";

/** La copia de Geeper que corre (en las pruebas, otra). */
const repo = () => process.env.GEEPER_ACTUALIZAR_REPO ?? process.cwd();
/** Cada cuánto se mira de nuevo la rama remota (el botón «Buscar ahora» no espera). */
const CADA_MS = 10 * 60_000;
const MAX_NOVEDADES = 20;

export interface Novedad {
  hash: string;
  titulo: string;
  fecha: string;
}

export interface EstadoActualizacion {
  /** Si esta instalación se actualiza desde el repo. */
  puede: boolean;
  /** Los cambios que llegarían, el más nuevo primero (como mucho 20). */
  novedades: Novedad[];
  /** Cuántos cambios nuevos hay en total. */
  cuantas: number;
  /** Si al actualizar hay que reiniciar Geeper. */
  reinicia: boolean;
  revisado: string | null;
  enCurso: boolean;
  error: string | null;
}

interface Memoria {
  estado: EstadoActualizacion;
  revisadoMs: number;
  revisando: Promise<EstadoActualizacion> | null;
}
const g = globalThis as unknown as { __actualizarGeeper?: Memoria };
const vacio = (puede: boolean): EstadoActualizacion => ({ puede, novedades: [], cuantas: 0, reinicia: false, revisado: null, enCurso: false, error: null });
const memoria = (g.__actualizarGeeper ??= { estado: vacio(false), revisadoMs: 0, revisando: null });

/** Se actualiza desde el repo sólo si corre de una copia de git en desarrollo (no la web ni la app instalada). */
export function sePuedeActualizar(): boolean {
  return !ES_WEB && process.env.NODE_ENV !== "production" && existsSync(path.join(repo(), ".git"));
}

/** Archivos que sólo se leen al arrancar: si cambian, hay que reiniciar Geeper en vivo (función pura). */
export function necesitaReiniciar(archivos: string[]): boolean {
  return archivos.some((a) => /^(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|prisma\/schema\.prisma|next\.config\.[cm]?[jt]s|scripts\/en-vivo\.ts|scripts\/escritorio\/en-vivo\.sh)$/.test(a));
}

/** Si hay que correr `pnpm install` (función pura). */
export const necesitaInstalar = (archivos: string[]) => archivos.some((a) => a === "package.json" || a === "pnpm-lock.yaml");

/** La dirección https de un remoto de GitHub por SSH, para traer sin llave (función pura). */
export function remotoHttps(url: string): string | null {
  const m = /^git@github\.com:([\w.-]+\/[\w.-]+?)(?:\.git)?$/.exec(url.trim()) ?? /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(url.trim());
  return m ? `https://github.com/${m[1]}.git` : null;
}

/** «feat(apps): los programas se abren…» → «Los programas se abren…» (función pura). */
export function tituloLegible(titulo: string): string {
  const t = titulo.replace(/^\w+(\([^)]*\))?!?:\s*/, "").trim();
  return t ? t[0]!.toLocaleUpperCase("es") + t.slice(1) : titulo;
}

/** `git log --format=%h%x09%s%x09%cI` a novedades, con títulos para la persona (función pura). */
export function leerNovedades(salida: string): Novedad[] {
  return salida.split("\n").filter(Boolean).map((l) => {
    const [hash = "", titulo = "", fecha = ""] = l.split("\t");
    return { hash, titulo: tituloLegible(titulo), fecha };
  });
}

/** Por qué no se pudo juntar, en palabras para la persona (función pura). */
export function motivoDelChoque(salida: string, enConflicto: string[]): string {
  if (enConflicto.length) {
    return `Los cambios nuevos chocan con cambios de esta computadora en ${enConflicto.slice(0, 3).join(", ")}${enConflicto.length > 3 ? "…" : ""}. No se cambió nada; pídele a quien programa Geeper que los junte.`;
  }
  const pisaria = /would be overwritten by merge:\s*\n((?:\s+\S.*\n?)+)/.exec(salida);
  if (pisaria) {
    const archivos = pisaria[1]!.split("\n").map((l) => l.trim()).filter(Boolean);
    return `Hay cambios sin guardar en ${archivos.slice(0, 3).join(", ")}${archivos.length > 3 ? "…" : ""}, y la actualización los tocaría. Vuelve a intentar cuando se guarden.`;
  }
  if (/registered in the index|Please commit your changes|Your local changes/.test(salida)) {
    return "Hay cambios a medio guardar en esta computadora. Vuelve a intentar en un rato, cuando se guarden.";
  }
  return "No se pudieron juntar los cambios nuevos. No se cambió nada.";
}

const ENTORNO_GIT = { GIT_TERMINAL_PROMPT: "0", GIT_SSH_COMMAND: "ssh -o BatchMode=yes -o ConnectTimeout=10", LC_ALL: "C" };
const git = (args: string[], timeout = 60_000) => correr("git", args, { cwd: repo(), env: ENTORNO_GIT, permitirFallo: true, timeout, signal: null });

/** La rama remota que sigue esta copia: `{ remoto: "origin", rama: "integracion/…" }`. */
async function seguida(): Promise<{ remoto: string; rama: string } | null> {
  const r = await git(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]);
  const [remoto, ...resto] = r.stdout.trim().split("/");
  return r.codigo === 0 && remoto && resto.length ? { remoto, rama: resto.join("/") } : null;
}

/** Trae lo último de la rama remota: por SSH y, si no hay llave, por https (el repo es público). */
async function traer(s: { remoto: string; rama: string }): Promise<string | null> {
  const ssh = await git(["fetch", "--quiet", s.remoto, s.rama]);
  if (ssh.codigo === 0) return null;
  const url = remotoHttps((await git(["remote", "get-url", s.remoto])).stdout);
  if (url) {
    const https = await git(["fetch", "--quiet", url, `+refs/heads/${s.rama}:refs/remotes/${s.remoto}/${s.rama}`]);
    if (https.codigo === 0) return null;
  }
  return "No se pudo revisar si hay cambios nuevos (¿hay internet?).";
}

async function revisarAhora(): Promise<EstadoActualizacion> {
  const s = await seguida();
  if (!s) return { ...vacio(true), revisado: new Date().toISOString(), error: "Esta copia no sigue ninguna rama remota." };
  const error = await traer(s);
  const cuantas = Number((await git(["rev-list", "--count", "--no-merges", "HEAD..@{u}"])).stdout.trim()) || 0;
  const novedades = cuantas ? leerNovedades((await git(["log", "--no-merges", `--max-count=${MAX_NOVEDADES}`, "--format=%h%x09%s%x09%cI", "HEAD..@{u}"])).stdout) : [];
  const archivos = cuantas ? (await git(["diff", "--name-only", "HEAD...@{u}"])).stdout.split("\n").filter(Boolean) : [];
  return { puede: true, novedades, cuantas, reinicia: necesitaReiniciar(archivos), revisado: new Date().toISOString(), enCurso: false, error };
}

/** Lo que hay para actualizar; mira la rama remota cada 10 min (o ya, con `ahora`). */
export async function estadoActualizacion(ahora = false): Promise<EstadoActualizacion> {
  if (!sePuedeActualizar()) return vacio(false);
  if (memoria.estado.enCurso) return memoria.estado;
  if (!ahora && Date.now() - memoria.revisadoMs < CADA_MS && memoria.estado.puede) return memoria.estado;
  memoria.revisando ??= revisarAhora()
    .then((e) => {
      memoria.estado = e;
      memoria.revisadoMs = Date.now();
      return e;
    })
    .finally(() => (memoria.revisando = null));
  return memoria.revisando;
}

/** Si hay una tarea corriendo (reiniciar ahora la dejaría «interrumpida»). */
async function hayTareaCorriendo(): Promise<boolean> {
  return (await db.trabajo.count({ where: { estado: "corriendo" } }).catch(() => 1)) > 0;
}

/** El lanzador de Geeper en vivo, si es el que está corriendo (su ficha apunta a un proceso vivo). */
function lanzadorEnVivo(): string | null {
  const script = path.join(repo(), "scripts", "escritorio", "en-vivo.sh");
  const ficha = path.join(os.homedir(), ".local", "share", "geeper", `en-vivo-${process.env.PORT ?? 3300}.pid`);
  return existsSync(script) && existsSync(ficha) ? script : null;
}

export interface ResultadoActualizar {
  /** «listo»: ya está (la página se recarga); «reiniciando»: Geeper vuelve en un rato; «cerrar»: hay que cerrarlo y abrirlo a mano. */
  fin: "listo" | "reiniciando" | "cerrar";
  cuantas: number;
}

/** Trae todo lo nuevo y lo deja andando. Lanza un error con el motivo si no se puede. */
export async function actualizarGeeper(): Promise<ResultadoActualizar> {
  if (!sePuedeActualizar()) throw new Error("Esta instalación de Geeper se actualiza sola desde la app.");
  if (memoria.estado.enCurso) throw new Error("Ya se está actualizando.");
  memoria.estado = { ...memoria.estado, enCurso: true };
  try {
    const e = await revisarAhora();
    if (e.error && !e.cuantas) throw new Error(e.error);
    if (!e.cuantas) return { fin: "listo", cuantas: 0 };
    const archivos = (await git(["diff", "--name-only", "HEAD...@{u}"])).stdout.split("\n").filter(Boolean);
    const reinicia = necesitaReiniciar(archivos);
    if (reinicia && (await hayTareaCorriendo())) {
      throw new Error("Esta actualización reinicia Geeper: espera a que termine lo que está en marcha y vuelve a tocar «Actualizar».");
    }
    const junta = await git(["merge", "--no-edit", "-m", "chore: traer lo último de la rama remota", "@{u}"], 120_000);
    if (junta.codigo !== 0) {
      const enConflicto = (await git(["diff", "--name-only", "--diff-filter=U"])).stdout.split("\n").filter(Boolean);
      if (enConflicto.length) await git(["merge", "--abort"]);
      throw new Error(motivoDelChoque(`${junta.stdout}\n${junta.stderr}`, enConflicto));
    }
    if (necesitaInstalar(archivos)) {
      const inst = await correr("pnpm", ["install", "--frozen-lockfile"], { cwd: repo(), permitirFallo: true, timeout: 15 * 60_000, signal: null });
      if (inst.codigo !== 0) {
        throw new Error("Los cambios ya están, pero no se pudieron instalar las piezas nuevas. Pídele a quien programa Geeper que corra «pnpm install» en su carpeta y vuelve a abrirlo.");
      }
    }
    if (!reinicia) return { fin: "listo", cuantas: e.cuantas };
    const lanzador = lanzadorEnVivo();
    if (!lanzador) return { fin: "cerrar", cuantas: e.cuantas };
    // Aparte de Geeper (que se apaga en el camino): lo apaga y lo vuelve a abrir.
    const hijo = spawn("bash", ["-c", `sleep 1; "${lanzador}" parar; exec "${lanzador}"`], { cwd: repo(), detached: true, stdio: "ignore", windowsHide: true });
    hijo.on("error", () => {});
    hijo.unref();
    return { fin: "reiniciando", cuantas: e.cuantas };
  } finally {
    memoria.estado = { ...vacio(true), revisado: new Date().toISOString() };
    memoria.revisadoMs = 0;
  }
}
