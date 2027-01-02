/**
 * Los archivos del motor de ArtCraft: lo que la persona sube desde ArtCraft (una imagen de referencia, el
 * lienzo) y lo que Geeper le genera. Cada uno vive en su carpeta, `<datos>/_artcraft/medios/<token>/`, con
 * el archivo, una miniatura y sus datos. El token es al azar (128 bits): quien no lo tiene no puede pedir
 * el archivo, que es lo único que protege las descargas (el `<img>` de ArtCraft no manda la sesión).
 *
 * Sólo se guardan imágenes, videos, audios y modelos 3D (GLB) reconocidos por sus primeros bytes: nada que
 * un navegador pudiera ejecutar. Quitar algo desde ArtCraft lo saca de su biblioteca, pero el archivo se queda.
 */
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { correr } from "@/lib/proceso";
import { dirDatos, FFMPEG, FFPROBE } from "@/lib/rutas";
import { anotarNegocio } from "@/lib/pertenencia";

/** «mesh» es un modelo 3D (GLB) para la escena 3D de ArtCraft. */
export type ClaseMedio = "image" | "video" | "audio" | "mesh";

export interface Medio {
  token: string;
  clase: ClaseMedio;
  /** Extensión y tipo a la vez: png, jpg, webp, mp4, webm, mov, wav, mp3, glb. */
  tipo: string;
  creado: string;
  /** «biblioteca»: un modelo de la biblioteca 3D (Poly Haven o los objetos de Geeper), bajado al elegirlo. */
  origen: "generado" | "subido" | "biblioteca";
  /** Archivo de paso que ArtCraft sube solo (el lienzo, una máscara): no va a la biblioteca. */
  interno: boolean;
  /** Las imágenes de una misma tanda comparten lote. */
  lote?: string;
  prompt?: string;
  /** El id de modelo que pidió ArtCraft (con él vuelve a elegirlo al «recrear»). */
  modelo?: string;
  /** El motor de esta PC que lo hizo, con el nombre que se ve en ArtCraft. */
  motor?: string;
  /** El trabajo de la cola de Geeper que lo creó. */
  trabajo?: string;
  ancho?: number;
  alto?: number;
  milisegundos?: number;
  nombre?: string;
  /** Dónde lo pone la escena 3D de ArtCraft: object, location, creature, character, image_plane… */
  categoria?: string;
  /** El modelo 3D del que salió éste (su versión liviana). */
  deModelo?: string;
  /** Cuándo lo quitó la persona de la biblioteca de ArtCraft. */
  quitado?: string;
}

export const TIPOS_DE_MEDIO: Record<string, { clase: ClaseMedio; mime: string }> = {
  png: { clase: "image", mime: "image/png" },
  jpg: { clase: "image", mime: "image/jpeg" },
  webp: { clase: "image", mime: "image/webp" },
  mp4: { clase: "video", mime: "video/mp4" },
  webm: { clase: "video", mime: "video/webm" },
  mov: { clase: "video", mime: "video/quicktime" },
  wav: { clase: "audio", mime: "audio/wav" },
  mp3: { clase: "audio", mime: "audio/mpeg" },
  glb: { clase: "mesh", mime: "model/gltf-binary" },
};

export const ES_TOKEN = /^m_[a-f0-9]{32}$/;
export const nuevoToken = (prefijo = "m") => `${prefijo}_${randomBytes(16).toString("hex")}`;

export const dirMotor = () => path.join(dirDatos(), "_artcraft");
const dirMedios = () => path.join(dirMotor(), "medios");

function dirDe(token: string): string {
  if (!ES_TOKEN.test(token)) throw new Error("Token de medio inválido");
  return path.join(dirMedios(), token);
}
export const rutaArchivo = (m: Pick<Medio, "token" | "tipo">) => path.join(dirDe(m.token), `archivo.${m.tipo}`);
export const rutaMiniatura = (token: string) => path.join(dirDe(token), "miniatura.jpg");

/** El tipo de un archivo por sus primeros bytes, o null si no es de los que se guardan. */
export function tipoDeBytes(b: Buffer): string | null {
  if (b.length < 12) return null;
  const ascii = (desde: number, hasta: number) => b.toString("latin1", desde, hasta);
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WAVE") return "wav";
  if (ascii(4, 8) === "ftyp") return ascii(8, 10) === "qt" ? "mov" : "mp4";
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "webm";
  if (ascii(0, 4) === "glTF" && b.readUInt32LE(4) === 2) return "glb";
  if (ascii(0, 3) === "ID3" || (b[0] === 0xff && (b[1]! & 0xe0) === 0xe0)) return "mp3";
  return null;
}

async function primerosBytes(ruta: string): Promise<Buffer> {
  const f = await fs.open(ruta, "r");
  try {
    const b = Buffer.alloc(16);
    const { bytesRead } = await f.read(b, 0, 16, 0);
    return b.subarray(0, bytesRead);
  } finally {
    await f.close();
  }
}

/** Ancho, alto y duración según ffprobe; lo que no se pueda medir queda sin dato. */
async function medir(ruta: string): Promise<Pick<Medio, "ancho" | "alto" | "milisegundos">> {
  try {
    const r = await correr(FFPROBE, ["-v", "error", "-show_entries", "stream=width,height:format=duration", "-of", "json", ruta], { permitirFallo: true });
    const j = JSON.parse(r.stdout || "{}") as { streams?: { width?: number; height?: number }[]; format?: { duration?: string } };
    const v = j.streams?.find((s) => s.width && s.height);
    const segundos = Number(j.format?.duration);
    return { ancho: v?.width, alto: v?.height, milisegundos: Number.isFinite(segundos) && segundos > 0 ? Math.round(segundos * 1000) : undefined };
  } catch {
    return {};
  }
}

const cache = () => {
  const g = globalThis as unknown as { __artcraftMedios?: { dir: string; mapa: Map<string, Medio> } };
  if (g.__artcraftMedios?.dir !== dirMedios()) g.__artcraftMedios = { dir: dirMedios(), mapa: new Map() };
  return g.__artcraftMedios.mapa;
};

async function escribirDatos(m: Medio): Promise<void> {
  const destino = path.join(dirDe(m.token), "datos.json");
  await fs.writeFile(`${destino}.tmp`, JSON.stringify(m, null, 2));
  await fs.rename(`${destino}.tmp`, destino);
  cache().set(m.token, m);
}

export type DatosDeMedio = Partial<Pick<Medio, "interno" | "lote" | "prompt" | "modelo" | "motor" | "trabajo" | "nombre" | "categoria" | "deModelo">> & Pick<Medio, "origen">;

/**
 * Guarda un archivo (por ruta o por sus bytes) como medio nuevo. Lanza si no es imagen, video, audio ni GLB.
 * `token` fija el token (los modelos de la biblioteca 3D tienen uno que no cambia); si no, uno al azar.
 */
export async function guardarMedio(fuente: { ruta: string } | { bytes: Buffer }, datos: DatosDeMedio, token = nuevoToken()): Promise<Medio> {
  const cabeza = "bytes" in fuente ? fuente.bytes.subarray(0, 16) : await primerosBytes(fuente.ruta);
  const tipo = tipoDeBytes(cabeza);
  if (!tipo) throw new Error("Ese archivo no es una imagen, un video, un audio ni un modelo 3D (GLB) que se pueda usar aquí.");
  await fs.mkdir(dirDe(token), { recursive: true });
  const archivo = rutaArchivo({ token, tipo });
  if ("bytes" in fuente) await fs.writeFile(archivo, fuente.bytes);
  else await fs.copyFile(fuente.ruta, archivo);
  const clase = TIPOS_DE_MEDIO[tipo]!.clase;
  const medidas = clase === "mesh" ? {} : await medir(archivo);
  if (clase === "image" || clase === "video") {
    // Una miniatura liviana para las listas. Si ffmpeg no puede, se sirve el archivo entero (imagen) o nada.
    await correr(FFMPEG, ["-v", "error", "-y", "-i", archivo, "-frames:v", "1", "-vf", "scale='min(768,iw)':-2", "-q:v", "4", rutaMiniatura(token)], { permitirFallo: true }).catch(() => {});
  }
  const m: Medio = { ...datos, token, clase, tipo, creado: new Date().toISOString(), interno: datos.interno ?? false, ...medidas };
  await escribirDatos(m);
  // Lo que sale de un trabajo es del negocio de ese trabajo (medios de la Biblioteca).
  if (!m.interno && !m.trabajo && m.origen !== "biblioteca") anotarNegocio(`medio:${token}`);
  return m;
}

export async function leerMedio(token: string): Promise<Medio | null> {
  if (!ES_TOKEN.test(token)) return null;
  const previo = cache().get(token);
  if (previo) return previo;
  try {
    const m = JSON.parse(await fs.readFile(path.join(dirDe(token), "datos.json"), "utf8")) as Medio;
    cache().set(token, m);
    return m;
  } catch {
    return null;
  }
}

/** Todos los medios, del más nuevo al más viejo (también los internos y los quitados: filtra quien llama). */
export async function listarMedios(): Promise<Medio[]> {
  if (!existsSync(dirMedios())) return [];
  const tokens = (await fs.readdir(dirMedios())).filter((t) => ES_TOKEN.test(t));
  const medios = (await Promise.all(tokens.map(leerMedio))).filter((m): m is Medio => m !== null);
  return medios.sort((a, b) => b.creado.localeCompare(a.creado));
}

/** El nombre que la persona le pone desde la biblioteca de ArtCraft (sin saltos de línea ni caracteres de control). */
export async function renombrarMedio(token: string, nombre: string): Promise<boolean> {
  const m = await leerMedio(token);
  if (!m) return false;
  const limpio = nombre.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 200);
  await escribirDatos({ ...m, nombre: limpio || undefined });
  return true;
}

/** Lo saca de la biblioteca de ArtCraft; el archivo se queda en el disco. */
export async function quitarMedio(token: string): Promise<boolean> {
  const m = await leerMedio(token);
  if (!m) return false;
  if (!m.quitado) await escribirDatos({ ...m, quitado: new Date().toISOString() });
  return true;
}

/** Vuelve a mostrar lo que se quitó (su archivo nunca se borró). */
export async function restaurarMedio(token: string): Promise<boolean> {
  const m = await leerMedio(token);
  if (!m) return false;
  if (m.quitado) await escribirDatos({ ...m, quitado: undefined });
  return true;
}
