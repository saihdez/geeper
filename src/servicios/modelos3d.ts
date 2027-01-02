/**
 * Los modelos 3D de la biblioteca (GLB): los hechos desde una foto, los que se suben y los que arma ArtCraft.
 * «Abrir en Blender» deja un `.blend` al lado del modelo la primera vez y después abre siempre ése, así los
 * cambios que se guardan en Blender no se pierden.
 */
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Formato3d } from "@/lib/foto3d-catalogo";
import { guardarMedio, leerMedio, listarMedios, rutaArchivo, rutaMiniatura, type Medio } from "@/servicios/artcraft-motor/medios";
import { abrirEnBlender } from "@/lib/blender-editar";
import { binBlender, entornoBlender, versionBlender } from "@/lib/blender";
import { correr } from "@/lib/proceso";
import { RAIZ_REPO } from "@/lib/rutas";

export const MAX_GLB = 200 * 1024 * 1024;

export interface Modelo3d {
  token: string;
  nombre: string;
  creado: string;
  motor: string | null;
  bytes: number;
  /** Caras (triángulos) y vértices; null si el archivo no lo dice. */
  malla: { caras: number; vertices: number } | null;
  /** Si es la versión liviana de otro: cuál. */
  deModelo: string | null;
  /** Tiene miniatura (la foto de la que salió). */
  miniatura: boolean;
}

interface GltfMinimo {
  meshes?: { primitives?: { mode?: number; indices?: number; attributes?: { POSITION?: number } }[] }[];
  accessors?: { count?: number }[];
}

/** Caras y vértices de un modelo, contados en su índice sin abrir la malla (función pura). */
export function contarMalla(g: GltfMinimo): { caras: number; vertices: number } | null {
  let caras = 0;
  let vertices = 0;
  for (const p of (g.meshes ?? []).flatMap((m) => m.primitives ?? [])) {
    if ((p.mode ?? 4) !== 4) continue;
    const v = g.accessors?.[p.attributes?.POSITION ?? -1]?.count ?? 0;
    vertices += v;
    caras += Math.floor((p.indices === undefined ? v : (g.accessors?.[p.indices]?.count ?? 0)) / 3);
  }
  return caras ? { caras, vertices } : null;
}

const mallas = new Map<string, { caras: number; vertices: number } | null>();

/** Lee sólo el índice del GLB (los primeros KB), y una vez: el archivo de un modelo no cambia. */
async function mallaDe(m: Medio): Promise<{ caras: number; vertices: number } | null> {
  const previa = mallas.get(m.token);
  if (previa !== undefined) return previa;
  try {
    const f = await fs.open(rutaArchivo(m));
    try {
      const cab = Buffer.alloc(20);
      await f.read(cab, 0, 20, 0);
      const largo = cab.readUInt32LE(12);
      if (largo > 16 * 1024 * 1024) return null;
      const texto = Buffer.alloc(largo);
      await f.read(texto, 0, largo, 20);
      const malla = contarMalla(JSON.parse(texto.toString("utf8")) as GltfMinimo);
      mallas.set(m.token, malla);
      return malla;
    } finally {
      await f.close();
    }
  } catch {
    return null;
  }
}

export async function comoModelo(m: Medio): Promise<Modelo3d> {
  const bytes = await fs.stat(rutaArchivo(m)).then((s) => s.size, () => 0);
  const malla = await mallaDe(m);
  return { token: m.token, nombre: m.nombre ?? "Modelo 3D", creado: m.creado, motor: m.motor ?? null, bytes, malla, deModelo: m.deModelo ?? null, miniatura: existsSync(rutaMiniatura(m.token)) };
}

/** Los modelos de la persona, del más nuevo al más viejo (sin los de la biblioteca de Poly Haven). */
export async function listarModelos3d(): Promise<Modelo3d[]> {
  const suyos = (await listarMedios()).filter((m) => m.clase === "mesh" && !m.interno && !m.quitado && m.origen !== "biblioteca");
  return Promise.all(suyos.map(comoModelo));
}

/**
 * ¿Es un GLB entero que no pide archivos de afuera? (función pura). Uno con direcciones adentro podría hacer
 * que Blender o el visor lean otros archivos de la PC o llamen a internet.
 */
export function glbSinReferencias(b: Buffer): boolean {
  if (b.length < 20 || b.toString("latin1", 0, 4) !== "glTF" || b.readUInt32LE(4) !== 2 || b.readUInt32LE(8) !== b.length || b.toString("latin1", 16, 20) !== "JSON") return false;
  const fin = 20 + b.readUInt32LE(12);
  if (fin > b.length) return false;
  try {
    const g = JSON.parse(b.toString("utf8", 20, fin)) as { meshes?: unknown[]; buffers?: { uri?: unknown }[]; images?: { uri?: unknown }[] };
    const propio = (x: { uri?: unknown }) => x.uri === undefined || (typeof x.uri === "string" && x.uri.startsWith("data:"));
    return !!g.meshes?.length && [...(g.buffers ?? []), ...(g.images ?? [])].every(propio);
  } catch {
    return false;
  }
}

export async function subirModelo3d(bytes: Buffer, nombre: string): Promise<Modelo3d> {
  if (!glbSinReferencias(bytes)) throw new Error("Ese archivo no se puede usar: sube un modelo 3D en formato GLB, con todo adentro.");
  const limpio = nombre.replace(/\.glb$/i, "").trim().slice(0, 80) || "Modelo 3D";
  return comoModelo(await guardarMedio({ bytes }, { origen: "subido", nombre: limpio, categoria: "object" }));
}

/** Corre un guion de Blender sin ventana, sin tocar la configuración de la persona. */
export async function guionBlender(guion: string, args: string[], op: { log?: (l: string) => void; signal?: AbortSignal; timeout?: number; hilos?: number } = {}): Promise<void> {
  const { hilos, ...resto } = op;
  await correr(binBlender(), ["-b", "--factory-startup", "--offline-mode", "--disable-autoexec", ...(hilos ? ["-t", String(hilos)] : []), "--python-exit-code", "1", "--python", path.join(RAIZ_REPO, "py", "blender", guion), "--", ...args], { env: entornoBlender(), timeout: 5 * 60_000, ...resto });
}

/** El modelo, o el error que se le muestra a la persona. */
export async function exigirModelo(token: string): Promise<Medio> {
  const m = await leerMedio(token);
  if (!m || m.clase !== "mesh" || m.quitado) throw new Error("Ese modelo ya no está.");
  if (!(await versionBlender())) throw new Error("Falta Blender: instálalo con un clic en Sistema.");
  return m;
}

/** El modelo en otro formato, para otros programas. OBJ va en un .zip, con sus imágenes. */
export async function exportarModelo(token: string, formato: Exclude<Formato3d, "glb">, signal?: AbortSignal): Promise<{ bytes: Buffer; archivo: string }> {
  const m = await exigirModelo(token);
  const paso = await fs.mkdtemp(path.join(tmpdir(), "geeper-exportar3d-"));
  try {
    const ext = formato === "obj" ? "zip" : formato;
    const salida = path.join(paso, `salida.${ext}`);
    await guionBlender("exportar3d.py", [rutaArchivo(m), salida, paso], { signal });
    const nombre = (m.nombre ?? "modelo").replace(/[^\p{L}\p{N} ._-]+/gu, "").trim().slice(0, 80) || "modelo";
    return { bytes: await fs.readFile(salida), archivo: `${nombre}.${ext}` };
  } finally {
    await fs.rm(paso, { recursive: true, force: true });
  }
}

const armando = new Map<string, Promise<void>>();

async function armarBlend(glb: string, blend: string): Promise<void> {
  const tmp = `${blend}.nuevo.blend`;
  try {
    await guionBlender("glb_a_blend.py", [glb, tmp]);
    await fs.rename(tmp, blend);
  } finally {
    await fs.rm(tmp, { force: true }).catch(() => {});
  }
}

/** El `.blend` del modelo; la primera vez lo arma (procesador, unos segundos). */
export async function blendDeModelo(token: string): Promise<string> {
  const glb = rutaArchivo(await exigirModelo(token));
  const blend = path.join(path.dirname(glb), "modelo.blend");
  if (existsSync(blend)) return blend;
  // Dos clics seguidos no lo arman dos veces.
  let p = armando.get(token);
  if (!p) armando.set(token, (p = armarBlend(glb, blend).finally(() => armando.delete(token))));
  await p;
  return blend;
}

export const abrirModeloEnBlender = async (token: string) => abrirEnBlender(await blendDeModelo(token));
