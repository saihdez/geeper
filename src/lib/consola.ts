/**
 * «Tus juegos de consola» (sección Juegos): las texturas y los sonidos de un juego de PS2 propio.
 *
 * La persona sube la imagen de su disco (ISO o BIN). `py/recursos_consola.py`, con las herramientas de
 * console-skill (py/consola/, MIT), copia sus archivos, busca las texturas TIM2 y los sonidos VAG (también
 * dentro de archivos empaquetados) y los pasa a PNG y WAV para verlos, escucharlos y usarlos en un video.
 * Para cambiar una, la persona sube su versión: Geeper la lleva con ffmpeg al tamaño justo (imagen) o a la
 * frecuencia y el largo del original (sonido), y el script la devuelve al formato del juego en una copia del
 * archivo (mod/). El disco copiado no se toca; «Descargar mis cambios» da un .zip sólo con lo cambiado.
 *
 * Todo en CPU y local. Datos en `<datos>/consola/<id>/`: juego.json, indice.json, disco/, piezas/ (las
 * originales), vista/ (PNG y WAV), cambios/ y mod/.
 */
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { dentroDe, escribirAtomico } from "./archivos";
import { ffmpeg } from "./media";
import { ESCRITORIO, PYTHON_SISTEMA } from "./plataforma";
import { correr, type Registro } from "./proceso";
import { dirDatos, PYTHON_VOZ, RAIZ_REPO } from "./rutas";

/** En la app, el Python del estudio (el del sistema puede no estar); aquí, el del sistema. Sólo biblioteca estándar. */
const PYTHON = ESCRITORIO ? PYTHON_VOZ : PYTHON_SISTEMA;
const SCRIPT = path.join(RAIZ_REPO, "py", "recursos_consola.py");

export const IdConsola = z.string().regex(/^[a-z0-9][a-z0-9-]{4,60}$/);
export const IdPieza = z.string().regex(/^[ts]\d{1,6}$/);

/** Imágenes de disco que se aceptan. */
export const EXT_DISCO = new Set([".iso", ".bin", ".img"]);
/** Un DVD de doble capa: 8,5 GB. */
export const MAX_DISCO = 9 * 1024 ** 3;
export const EXT_IMAGEN = new Set([".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif"]);
export const EXT_AUDIO = new Set([".wav", ".mp3", ".m4a", ".ogg", ".flac", ".aac", ".opus"]);
export const MAX_REEMPLAZO = 200 * 1024 ** 2;

export interface MetaConsola {
  id: string;
  nombre: string;
  creado: string;
  estado: "abriendo" | "listo" | "fallido";
  error?: string;
  /** Del disco, al abrirlo. */
  volumen?: string;
  serial?: string | null;
  texturas?: number;
  sonidos?: number;
  completo?: boolean;
}

export interface Lugar { archivo: string; offset: number }
export interface Textura { id: string; ancho: number; alto: number; formato: string; imagenes: number; bytes: number; vista: string; lugares: Lugar[] }
export interface Sonido { id: string; segundos: number; frecuencia: number; nombre: string; bytes: number; vista: string; lugares: Lugar[] }
export interface IndiceConsola {
  volumen: string;
  serial: string | null;
  completo: boolean;
  archivos: number;
  texturas: Textura[];
  sonidos: Sonido[];
  omitidas: number;
  limite: boolean;
}

export const dirConsola = () => path.join(dirDatos(), "consola");
export const carpetaConsola = (id: string) => path.join(dirConsola(), IdConsola.parse(id));
/** Temporales de las subidas: en el mismo disco que los juegos, así pasarlos es renombrar. */
export const dirSubidas = () => path.join(dirConsola(), ".subidas");

async function leerJson<T>(ruta: string): Promise<T> {
  return JSON.parse(await fs.readFile(ruta, "utf8")) as T;
}

export async function leerMeta(id: string): Promise<MetaConsola> {
  return leerJson<MetaConsola>(path.join(carpetaConsola(id), "juego.json"));
}

async function guardarMeta(m: MetaConsola): Promise<void> {
  await escribirAtomico(path.join(carpetaConsola(m.id), "juego.json"), JSON.stringify(m, null, 2));
}

export async function listaConsola(): Promise<MetaConsola[]> {
  const nombres = await fs.readdir(dirConsola()).catch(() => [] as string[]);
  const metas = await Promise.all(nombres.filter((n) => IdConsola.safeParse(n).success).map((n) => leerMeta(n).catch(() => null)));
  return metas.filter((m): m is MetaConsola => m !== null).sort((a, b) => b.creado.localeCompare(a.creado));
}

/** «Mi Juego (USA).iso» → «Mi Juego (USA)». */
export function nombreDeArchivo(nombre: string): string {
  return path.basename(nombre).replace(/\.(iso|bin|img)$/i, "").replace(/[_]+/g, " ").trim().slice(0, 80) || "Mi juego";
}

function idNuevo(nombre: string): string {
  const base = nombre.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return `${base || "juego"}-${randomBytes(3).toString("hex")}`;
}

/** Deja la imagen subida en su carpeta y anota el juego como «abriendo» (el trabajo «consola.abrir» sigue). */
export async function crearJuegoConsola(nombreArchivo: string, temporal: string): Promise<MetaConsola> {
  const nombre = nombreDeArchivo(nombreArchivo);
  const id = idNuevo(nombre);
  const dir = carpetaConsola(id);
  await fs.mkdir(dir, { recursive: true });
  await fs.rename(temporal, path.join(dir, "imagen.iso"));
  const meta: MetaConsola = { id, nombre, creado: new Date().toISOString(), estado: "abriendo" };
  await guardarMeta(meta);
  return meta;
}

interface Respuesta { ok?: boolean; error?: string; [k: string]: unknown }

/** Corre una operación de py/recursos_consola.py. `alAvance` recibe las líneas «@@ {…}». */
async function script(pedido: Record<string, unknown>, op: { log?: Registro; signal?: AbortSignal; timeout?: number; alAvance?: (a: { etapa?: string; progreso?: number; archivo?: string }) => void } = {}): Promise<Respuesta> {
  const r = await correr(PYTHON, ["-I", SCRIPT], {
    entrada: JSON.stringify(pedido),
    permitirFallo: true,
    signal: op.signal,
    timeout: op.timeout,
    log: (linea) => {
      if (linea.startsWith("@@ ")) {
        try {
          op.alAvance?.(JSON.parse(linea.slice(3)) as { etapa?: string; progreso?: number });
        } catch {
          // una línea cortada no frena nada
        }
        return;
      }
      op.log?.(linea);
    },
  });
  const ultima = r.stdout.trim().split("\n").filter((l) => !l.startsWith("@@ ")).pop() ?? "";
  let j: Respuesta;
  try {
    j = JSON.parse(ultima) as Respuesta;
  } catch {
    throw new Error((r.stderr || r.stdout).trim().slice(-300) || "No respondió la herramienta de consola");
  }
  if (!j.ok) throw new Error(explicarError(j.error ?? "No se pudo"));
  return j;
}

/** Los mensajes de las herramientas (en inglés y con nombres técnicos) dichos simple. */
export function explicarError(e: string): string {
  if (/would be \d+ bytes|bigger than the original|más grande que la original/i.test(e)) return "Tu sonido no cabe en el lugar del original: hazlo un poco más corto.";
  if (/no parece la imagen|not an ISO|no primary volume|ISO 9660/i.test(e)) return "Ese archivo no parece la imagen de un disco de PS2 (ISO o BIN).";
  if (/size|width|height/i.test(e) && /png/i.test(e)) return "La imagen no quedó del tamaño de la original. Prueba con otra.";
  return e.replace(/\/[^\s'"]+/g, "…").slice(0, 300);
}

/** Trabajo «consola.abrir»: saca el disco y busca texturas y sonidos. Borra la imagen al terminar (ya está copiada). */
export async function abrirJuegoConsola(id: string, h: { log: Registro; etapa: (e: string, p: number) => Promise<void>; signal?: AbortSignal }): Promise<MetaConsola> {
  const dir = carpetaConsola(id);
  const imagen = path.join(dir, "imagen.iso");
  const meta = await leerMeta(id);
  if (!existsSync(imagen)) throw new Error("No encuentro la imagen del disco: súbela otra vez.");
  let ultimaEtapa = "";
  let ultimoAvance = 0;
  try {
    const r = await script({ op: "abrir", imagen, dir }, {
      log: h.log,
      signal: h.signal,
      alAvance: (a) => {
        // La etapa a la cola, sin saturar la base: cuando cambia o cada 2 % de avance.
        const p = Math.max(0, Math.min(1, a.progreso ?? 0));
        if (a.etapa && (a.etapa !== ultimaEtapa || p - ultimoAvance >= 0.02)) {
          ultimaEtapa = a.etapa;
          ultimoAvance = p;
          void h.etapa(a.etapa, p);
        }
      },
    });
    const listo: MetaConsola = {
      ...meta, estado: "listo", error: undefined,
      volumen: String(r.volumen ?? ""), serial: (r.serial as string | null) ?? null,
      texturas: Number(r.texturas ?? 0), sonidos: Number(r.sonidos ?? 0), completo: r.completo !== false,
    };
    await guardarMeta(listo);
    await fs.rm(imagen, { force: true });
    return listo;
  } catch (e) {
    await guardarMeta({ ...meta, estado: "fallido", error: e instanceof Error ? e.message : String(e) });
    throw e;
  }
}

export async function leerIndice(id: string): Promise<IndiceConsola> {
  return leerJson<IndiceConsola>(path.join(carpetaConsola(id), "indice.json"));
}

/** Las piezas que ya tienen tu versión, con la vista de cómo quedó en el juego. */
export async function cambiosConsola(id: string): Promise<Record<string, string>> {
  const dir = path.join(carpetaConsola(id), "cambios");
  const nombres = await fs.readdir(dir).catch(() => [] as string[]);
  const vistas: Record<string, string> = {};
  for (const n of nombres.sort()) {
    const m = /^([ts]\d+)(?:_\d+)?\.(png|wav)$/.exec(n);
    if (m && !vistas[m[1]!]) vistas[m[1]!] = `cambios/${n}`;
  }
  return vistas;
}

/** Un archivo que se puede mostrar o bajar: sólo PNG y WAV de vista/ y cambios/. */
export function archivoConsola(id: string, relativo: string): string {
  if (!/^(vista|cambios)\/[ts]\d+(?:_\d+)?\.(png|wav)$/.test(relativo)) throw new Error("No existe");
  return dentroDe(carpetaConsola(id), relativo);
}

/** Una operación a la vez por juego (dos cambios en el mismo archivo empaquetado se pisarían). */
const enCurso = new Map<string, Promise<unknown>>();
function enFila<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const antes = enCurso.get(id) ?? Promise.resolve();
  const ahora = antes.catch(() => undefined).then(fn);
  enCurso.set(id, ahora);
  void ahora.finally(() => {
    if (enCurso.get(id) === ahora) enCurso.delete(id);
  }).catch(() => undefined);
  return ahora;
}

/** Segundos que puede durar el reemplazo: un poco menos que el original (el formato del juego agrega un cuadro). */
export function largoMaximo(segundos: number): number {
  return Math.max(0.05, segundos > 0.5 ? segundos - 0.05 : segundos * 0.9);
}

/** Los argumentos de ffmpeg para llevar una imagen al tamaño exacto de la textura (llena y recorta el centro). */
export function argsTextura(entrada: string, ancho: number, alto: number, salida: string): string[] {
  return ["-v", "error", "-i", entrada, "-frames:v", "1", "-vf", `scale=${ancho}:${alto}:force_original_aspect_ratio=increase:flags=lanczos,crop=${ancho}:${alto},format=rgba`, salida];
}

/** Los argumentos de ffmpeg para llevar un audio a la frecuencia y el largo del sonido original (mono, 16 bits). */
export function argsSonido(entrada: string, frecuencia: number, segundos: number, salida: string): string[] {
  const t = largoMaximo(segundos);
  const fundido = Math.min(0.05, t / 4);
  return ["-v", "error", "-i", entrada, "-vn", "-ac", "1", "-ar", String(frecuencia || 22050), "-t", t.toFixed(3), "-af", `afade=t=out:st=${Math.max(0, t - fundido).toFixed(3)}:d=${fundido.toFixed(3)}`, "-c:a", "pcm_s16le", salida];
}

/** Pone tu imagen o audio (`archivo`, ya en disco) en lugar de la pieza. Devuelve la vista de cómo quedó. */
export async function ponerPieza(id: string, piezaId: string, archivo: string): Promise<string | null> {
  IdPieza.parse(piezaId);
  return enFila(id, async () => {
    const dir = carpetaConsola(id);
    const indice = await leerIndice(id);
    const tmp = path.join(dir, "tmp");
    await fs.mkdir(tmp, { recursive: true });
    try {
      let nuevo: string;
      if (piezaId.startsWith("t")) {
        const t = indice.texturas.find((x) => x.id === piezaId);
        if (!t) throw new Error("No existe esa textura");
        nuevo = path.join(tmp, `${piezaId}.png`);
        await ffmpeg(argsTextura(archivo, t.ancho, t.alto, nuevo)).catch(() => {
          throw new Error("No pude leer tu imagen. Prueba con un PNG o un JPG.");
        });
      } else {
        const s = indice.sonidos.find((x) => x.id === piezaId);
        if (!s) throw new Error("No existe ese sonido");
        nuevo = path.join(tmp, `${piezaId}.wav`);
        await ffmpeg(argsSonido(archivo, s.frecuencia, s.segundos, nuevo)).catch(() => {
          throw new Error("No pude leer tu audio. Prueba con un WAV o un MP3.");
        });
      }
      const r = await script({ op: "poner", dir, id: piezaId, nuevo }, { timeout: 5 * 60_000 });
      return typeof r.vista === "string" ? r.vista : null;
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });
}

/** Vuelve la pieza a la original. */
export async function quitarPieza(id: string, piezaId: string): Promise<void> {
  IdPieza.parse(piezaId);
  await enFila(id, () => script({ op: "quitar", dir: carpetaConsola(id), id: piezaId }, { timeout: 5 * 60_000 }));
}

/** El .zip con los archivos cambiados (se rearma cada vez). */
export async function zipCambios(id: string): Promise<string> {
  return enFila(id, async () => {
    const meta = await leerMeta(id);
    const salida = path.join(carpetaConsola(id), "mis-cambios.zip");
    await script({ op: "empaquetar", dir: carpetaConsola(id), salida, nombre: meta.nombre }, { timeout: 10 * 60_000 });
    return salida;
  });
}

/** Borra el juego de Geeper (la copia del disco y tus cambios). Tu imagen original no se toca: ya no estaba aquí. */
export async function borrarJuegoConsola(id: string): Promise<void> {
  await enFila(id, () => fs.rm(carpetaConsola(id), { recursive: true, force: true }));
}
