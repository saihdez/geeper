/**
 * La biblioteca 3D que ve la escena 3D de ArtCraft en «Destacados»: los objetos que arma Geeper con Sculta
 * (sin la tarjeta, en milisegundos) y los 522 modelos de Poly Haven (CC0, gratis). La lista no baja nada:
 * cada modelo se baja (o se arma) la primera vez que alguien lo pone en la escena, se convierte en un GLB
 * y queda guardado como un medio más, con un token que no cambia.
 */
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { OBJETOS_3D, PALETAS_3D, type Objeto3d } from "@/lib/escenas3d-catalogo";
import { asegurarModelo, catalogoPh } from "@/lib/polyhaven";
import { armarObjeto } from "@/lib/sculta";
import { guardarMedio, leerMedio, type Medio } from "./medios";

export interface Pieza {
  token: string;
  fuente: "geeper" | "polyhaven";
  id: string;
  nombre: string;
  /** La pestaña de ArtCraft donde aparece: object, location o creature. */
  categoria: string;
}

export const tokenDePieza = (fuente: Pieza["fuente"], id: string) => `m_${createHash("md5").update(`biblioteca3d:${fuente}:${id}`).digest("hex")}`;

const LUGARES = new Set(["structures", "buildings", "rocks", "trees", "ground cover", "grass", "ships"]);

/** Las categorías de Poly Haven → la pestaña de ArtCraft (función pura). */
export function categoriaPh(categorias: string[]): "object" | "location" | "creature" {
  if (categorias.includes("creature")) return "creature";
  return categorias.some((c) => LUGARES.has(c)) ? "location" : "object";
}

export const piezasGeeper = (): Pieza[] =>
  OBJETOS_3D.map((o) => ({ token: tokenDePieza("geeper", o.id), fuente: "geeper", id: o.id, nombre: `${o.titulo} (Geeper)`, categoria: "object" }));

let memo: { hasta: number; piezas: Pieza[] } | null = null;

/** Primero los de Geeper; después los de Poly Haven, los más bajados primero. Sin internet, sólo los de Geeper. */
export async function catalogo3d(): Promise<Pieza[]> {
  if (memo && memo.hasta > Date.now()) return memo.piezas;
  const ph = await catalogoPh("models").catch(() => null);
  const piezas = [
    ...piezasGeeper(),
    ...(ph ?? []).map((r): Pieza => ({ token: tokenDePieza("polyhaven", r.id), fuente: "polyhaven", id: r.id, nombre: r.nombre, categoria: categoriaPh(r.categorias) })),
  ];
  // Si Poly Haven no respondió, se vuelve a probar pronto.
  memo = { hasta: Date.now() + (ph ? 10 * 60_000 : 30_000), piezas };
  return piezas;
}

const MIME_IMAGEN: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };

interface Gltf {
  buffers?: { uri?: string; byteLength: number }[];
  bufferViews?: { buffer: number; byteOffset?: number; byteLength: number }[];
  images?: { uri?: string; bufferView?: number; mimeType?: string }[];
  [k: string]: unknown;
}

/**
 * Junta un .gltf con sus .bin y texturas en un solo GLB (lo que carga la escena de ArtCraft). Sólo lee
 * archivos de la carpeta del .gltf. Sin dependencias: el GLB es el mismo JSON más un bloque binario.
 */
export async function gltfAGlb(rutaGltf: string): Promise<Buffer> {
  const dir = path.resolve(path.dirname(rutaGltf));
  const g = JSON.parse(await fs.readFile(rutaGltf, "utf8")) as Gltf;
  const trozos: Buffer[] = [];
  let largo = 0;
  const agregar = (b: Buffer) => {
    const desde = largo;
    trozos.push(b);
    largo += b.length;
    const relleno = (4 - (largo % 4)) % 4;
    if (relleno) {
      trozos.push(Buffer.alloc(relleno));
      largo += relleno;
    }
    return desde;
  };
  const leer = async (uri: string): Promise<{ datos: Buffer; mime?: string }> => {
    const data = /^data:([^;,]+)?(?:;base64)?,(.*)$/s.exec(uri);
    if (data) return { datos: Buffer.from(data[2]!, "base64"), mime: data[1] };
    const abs = path.resolve(dir, decodeURIComponent(uri));
    if (!abs.startsWith(dir + path.sep)) throw new Error("El modelo pide un archivo fuera de su carpeta.");
    return { datos: await fs.readFile(abs), mime: MIME_IMAGEN[path.extname(abs).toLowerCase()] };
  };

  const inicio: number[] = [];
  for (const b of g.buffers ?? []) {
    if (!b.uri) throw new Error("El modelo trae un bloque sin archivo.");
    inicio.push(agregar((await leer(b.uri)).datos));
  }
  const vistas = (g.bufferViews ??= []);
  for (const v of vistas) {
    v.byteOffset = (v.byteOffset ?? 0) + (inicio[v.buffer] ?? 0);
    v.buffer = 0;
  }
  for (const im of g.images ?? []) {
    if (!im.uri) continue;
    const { datos, mime } = await leer(im.uri);
    vistas.push({ buffer: 0, byteOffset: agregar(datos), byteLength: datos.length });
    im.bufferView = vistas.length - 1;
    im.mimeType = im.mimeType ?? mime ?? "image/png";
    delete im.uri;
  }
  const bin = Buffer.concat(trozos);
  if (bin.length) g.buffers = [{ byteLength: bin.length }];
  else delete g.buffers;
  if (!vistas.length) delete g.bufferViews;

  let json = Buffer.from(JSON.stringify(g), "utf8");
  if (json.length % 4) json = Buffer.concat([json, Buffer.alloc(4 - (json.length % 4), 0x20)]);
  const bloque = (tipo: number, datos: Buffer) => {
    const cabeza = Buffer.alloc(8);
    cabeza.writeUInt32LE(datos.length, 0);
    cabeza.writeUInt32LE(tipo, 4);
    return Buffer.concat([cabeza, datos]);
  };
  const cuerpo = Buffer.concat([bloque(0x4e4f534a, json), ...(bin.length ? [bloque(0x004e4942, bin)] : [])]);
  const cabeza = Buffer.alloc(12);
  cabeza.write("glTF", 0, "latin1");
  cabeza.writeUInt32LE(2, 4);
  cabeza.writeUInt32LE(12 + cuerpo.length, 8);
  return Buffer.concat([cabeza, cuerpo]);
}

const enCurso = new Map<string, Promise<Medio | null>>();
const COLORES_GEEPER = PALETAS_3D[0]!.colores;

async function hacerPieza(p: Pieza, log: (l: string) => void): Promise<Medio> {
  const datos = { origen: "biblioteca" as const, nombre: p.nombre, categoria: p.categoria };
  if (p.fuente === "polyhaven") return guardarMedio({ bytes: await gltfAGlb(await asegurarModelo(p.id, { log })) }, datos, p.token);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-objeto-"));
  try {
    const glb = await armarObjeto(p.id as Objeto3d, { principal: COLORES_GEEPER.principal, acento: COLORES_GEEPER.acento }, dir, { log });
    return await guardarMedio({ ruta: glb }, datos, p.token);
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * El medio de una pieza de la biblioteca: el guardado o, la primera vez, bajado/armado ahora (una sola vez
 * aunque lo pidan dos a la vez). null si el token no es de la biblioteca. Lanza si no se pudo hacer.
 */
export async function traerPieza(token: string, log: (l: string) => void = () => {}): Promise<Medio | null> {
  const ya = await leerMedio(token);
  if (ya) return ya;
  const p = (await catalogo3d()).find((x) => x.token === token);
  if (!p) return null;
  let promesa = enCurso.get(token);
  if (!promesa) {
    promesa = hacerPieza(p, log).finally(() => enCurso.delete(token));
    enCurso.set(token, promesa);
  }
  return promesa;
}
