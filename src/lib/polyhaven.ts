/**
 * Poly Haven (polyhaven.com) desde el servidor: catálogo, archivos de cada recurso y descarga verificada.
 * Todo lo suyo es CC0 y su API es gratis, también para uso comercial (sin clave). Sus condiciones piden que
 * cada llamada diga qué programa la hace (`USER_AGENT`) y que la interfaz nombre a Poly Haven
 * (polyhaven-catalogo.ts). Nada de leer su sitio web: sólo la API y sus archivos.
 *
 * El catálogo se guarda en `<datos>/polyhaven/` y se renueva cada semana; sin internet se usa el guardado.
 * Lo bajado queda en `<datos>/polyhaven/<tipo>/` y no se vuelve a bajar.
 */
import { createHash } from "node:crypto";
import { createWriteStream, existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import { GRUPOS_LUGAR, ID_POLYHAVEN, LUGARES_POR_GRUPO, miniaturaPh, type GrupoLugar, type RecursoPh } from "./polyhaven-catalogo";
import type { Registro } from "./proceso";
import { dirDatos } from "./rutas";

const API = process.env.GEEPER_POLYHAVEN_API ?? "https://api.polyhaven.com";
export const USER_AGENT = "Geeper (estudio de video de Dimerso)";
/** Sólo se baja de aquí (lo que devuelve la API apunta a estos dominios). */
const HOSTS = new Set(["dl.polyhaven.org", "cdn.polyhaven.com"]);
const UNA_SEMANA = 7 * 24 * 60 * 60_000;

export type TipoPh = "hdris" | "textures" | "models";
export const dirPolyhaven = () => path.join(dirDatos(), "polyhaven");

const AssetApi = z.object({
  name: z.string(),
  categories: z.array(z.string()).default([]),
  authors: z.record(z.string(), z.string()).default({}),
  download_count: z.number().default(0),
  thumbnail_url: z.string().optional(),
  backplates: z.boolean().optional(),
});
export interface RecursoGuardado extends RecursoPh {
  categorias: string[];
  descargas: number;
}

/** Respuesta de `/assets` → recursos válidos, los más bajados primero (función pura). */
export function recursosDe(datos: unknown): RecursoGuardado[] {
  if (!datos || typeof datos !== "object") return [];
  const lista: RecursoGuardado[] = [];
  for (const [id, v] of Object.entries(datos)) {
    const a = AssetApi.safeParse(v);
    if (!ID_POLYHAVEN.test(id) || !a.success) continue;
    lista.push({
      id,
      nombre: a.data.name,
      autores: Object.keys(a.data.authors),
      conFotos: !!a.data.backplates,
      miniatura: miniaturaPh(id),
      categorias: a.data.categories,
      descargas: a.data.download_count,
    });
  }
  return lista.sort((x, y) => y.descargas - x.descargas || x.id.localeCompare(y.id));
}

/** Los lugares de un grupo, sin las listas internas (función pura). */
export function lugaresDelGrupo(recursos: RecursoGuardado[], grupo: GrupoLugar, n = LUGARES_POR_GRUPO): RecursoPh[] {
  const g = GRUPOS_LUGAR.find((x) => x.id === grupo);
  if (!g) return [];
  const con: readonly string[] = g.con;
  const sin: readonly string[] = g.sin;
  return recursos.filter((r) => con.every((c) => r.categorias.includes(c)) && !sin.some((c) => r.categorias.includes(c))).slice(0, n).map(({ id, nombre, autores, conFotos, miniatura }) => ({ id, nombre, autores, conFotos, miniatura }));
}

async function pedirJson(ruta: string, signal?: AbortSignal): Promise<unknown> {
  const r = await fetch(`${API}${ruta}`, {
    headers: { "user-agent": USER_AGENT, accept: "application/json" },
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000),
  });
  if (!r.ok) throw new Error(`Poly Haven respondió ${r.status}`);
  return r.json();
}

const Guardado = z.object({ bajado: z.number(), datos: z.unknown() });

/**
 * El catálogo de un tipo. Se renueva si tiene más de una semana; si no hay internet, sirve el guardado
 * aunque sea viejo. Sin internet y sin nada guardado, avisa.
 */
export async function catalogoPh(tipo: TipoPh, op: { ahora?: number; signal?: AbortSignal } = {}): Promise<RecursoGuardado[]> {
  const ahora = op.ahora ?? Date.now();
  const archivo = path.join(dirPolyhaven(), `catalogo-${tipo}.json`);
  const previo = await fs.readFile(archivo, "utf8").then((t) => Guardado.parse(JSON.parse(t))).catch(() => null);
  if (previo && ahora - previo.bajado < UNA_SEMANA) return recursosDe(previo.datos);
  try {
    const datos = await pedirJson(`/assets?type=${tipo}`, op.signal);
    const recursos = recursosDe(datos);
    if (!recursos.length) throw new Error("Poly Haven devolvió una lista vacía");
    await fs.mkdir(path.dirname(archivo), { recursive: true });
    const tmp = `${archivo}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify({ bajado: ahora, datos }));
    await fs.rename(tmp, archivo);
    return recursos;
  } catch (e) {
    if (previo) return recursosDe(previo.datos);
    throw new Error(`No pude traer la lista de Poly Haven. Revisa que haya internet y prueba otra vez (${e instanceof Error ? e.message : String(e)}).`);
  }
}

const ArchivoPh = z.object({ url: z.string().url(), md5: z.string().regex(/^[a-f0-9]{32}$/), size: z.number().positive() });
export type ArchivoPh = z.infer<typeof ArchivoPh>;

/**
 * Del `/files/<id>` de un HDRI, el .hdr de la resolución pedida; si no está, la más cercana por debajo
 * (y si no, la más chica). Función pura.
 */
export function elegirHdri(files: unknown, resolucion: "1k" | "2k" | "4k" | "8k"): ArchivoPh | null {
  const hdri = (files as { hdri?: Record<string, { hdr?: unknown }> } | null)?.hdri;
  if (!hdri || typeof hdri !== "object") return null;
  const k = (r: string) => Number(/^(\d+)k$/.exec(r)?.[1] ?? NaN);
  const quiero = k(resolucion);
  const res = Object.keys(hdri).filter((r) => Number.isFinite(k(r)) && ArchivoPh.safeParse(hdri[r]?.hdr).success).sort((a, b) => k(a) - k(b));
  const elegida = [...res].reverse().find((r) => k(r) <= quiero) ?? res[0];
  return elegida ? ArchivoPh.parse(hdri[elegida]?.hdr) : null;
}

/** Baja `a` a `destino` comprobando su md5; sólo desde los dominios de Poly Haven. Escribe y renombra. */
export async function bajarVerificado(a: ArchivoPh, destino: string, op: { signal?: AbortSignal } = {}): Promise<void> {
  const url = new URL(a.url);
  if (url.protocol !== "https:" || !HOSTS.has(url.hostname)) throw new Error("Ese archivo no viene de Poly Haven.");
  await fs.mkdir(path.dirname(destino), { recursive: true });
  const r = await fetch(url, {
    headers: { "user-agent": USER_AGENT },
    signal: op.signal ? AbortSignal.any([op.signal, AbortSignal.timeout(10 * 60_000)]) : AbortSignal.timeout(10 * 60_000),
  });
  if (!r.ok || !r.body) throw new Error(`Poly Haven respondió ${r.status}`);
  const tmp = `${destino}.${process.pid}.tmp`;
  const hash = createHash("md5");
  const cuerpo = Readable.fromWeb(r.body as import("node:stream/web").ReadableStream<Uint8Array>);
  cuerpo.on("data", (d: Buffer) => hash.update(d));
  try {
    await pipeline(cuerpo, createWriteStream(tmp));
    if (hash.digest("hex") !== a.md5) throw new Error("El archivo llegó incompleto o cambiado (no coincide su suma).");
    await fs.rename(tmp, destino);
  } catch (e) {
    await fs.rm(tmp, { force: true });
    throw e;
  }
}

/**
 * El HDRI de un lugar, bajado si falta (4k: se ve de fondo; con el desenfoque de la cámara alcanza).
 * Devuelve su ruta.
 */
export async function asegurarLugar(id: string, op: { log: Registro; signal?: AbortSignal; resolucion?: "1k" | "2k" | "4k" | "8k" }): Promise<string> {
  if (!ID_POLYHAVEN.test(id)) throw new Error("Ese lugar no es válido.");
  const res = op.resolucion ?? "4k";
  const destino = path.join(dirPolyhaven(), "hdris", `${id}_${res}.hdr`);
  if (existsSync(destino)) return destino;
  try {
    const a = elegirHdri(await pedirJson(`/files/${id}`, op.signal), res);
    if (!a) throw new Error("Poly Haven no tiene ese lugar en .hdr");
    op.log(`Bajo el lugar «${id}» de Poly Haven (${Math.round(a.size / 1e6)} MB).`);
    await bajarVerificado(a, destino, { signal: op.signal });
    return destino;
  } catch (e) {
    if (op.signal?.aborted) throw e;
    throw new Error(`No pude bajar el lugar de Poly Haven. Revisa que haya internet y prueba otra vez (${e instanceof Error ? e.message : String(e)}).`);
  }
}
