/**
 * Los modelos 3D de la biblioteca (GLB): los hechos desde una foto, los que se suben y los que arma ArtCraft.
 * «Abrir en Blender» deja un `.blend` al lado del modelo la primera vez y después abre siempre ése, así los
 * cambios que se guardan en Blender no se pierden.
 */
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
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
  /** Tiene miniatura (la foto de la que salió). */
  miniatura: boolean;
}

export async function comoModelo(m: Medio): Promise<Modelo3d> {
  const bytes = await fs.stat(rutaArchivo(m)).then((s) => s.size, () => 0);
  return { token: m.token, nombre: m.nombre ?? "Modelo 3D", creado: m.creado, motor: m.motor ?? null, bytes, miniatura: existsSync(rutaMiniatura(m.token)) };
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

const armando = new Map<string, Promise<void>>();

async function armarBlend(glb: string, blend: string): Promise<void> {
  const tmp = `${blend}.nuevo.blend`;
  try {
    await correr(binBlender(), ["-b", "--factory-startup", "--offline-mode", "--disable-autoexec", "--python-exit-code", "1", "--python", path.join(RAIZ_REPO, "py", "blender", "glb_a_blend.py"), "--", glb, tmp], { env: entornoBlender(), timeout: 5 * 60_000 });
    await fs.rename(tmp, blend);
  } finally {
    await fs.rm(tmp, { force: true }).catch(() => {});
  }
}

/** El `.blend` del modelo; la primera vez lo arma (procesador, unos segundos). */
export async function blendDeModelo(token: string): Promise<string> {
  const m = await leerMedio(token);
  if (!m || m.clase !== "mesh" || m.quitado) throw new Error("Ese modelo ya no está.");
  if (!(await versionBlender())) throw new Error("Falta Blender: instálalo con un clic en Sistema.");
  const glb = rutaArchivo(m);
  const blend = path.join(path.dirname(glb), "modelo.blend");
  if (existsSync(blend)) return blend;
  // Dos clics seguidos no lo arman dos veces.
  let p = armando.get(token);
  if (!p) armando.set(token, (p = armarBlend(glb, blend).finally(() => armando.delete(token))));
  await p;
  return blend;
}

export const abrirModeloEnBlender = async (token: string) => abrirEnBlender(await blendDeModelo(token));
