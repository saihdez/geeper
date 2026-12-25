import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { imagenEnMovimiento } from "./movimiento";
import type { Response } from "playwright-core";

export const formatos: Record<string, string> = {
  ".mp4":"video/mp4", ".webm":"video/webm", ".avif": "image/avif", ".glb": "model/gltf-binary", ".gltf": "model/gltf+json",
  ".woff2": "font/woff2", ".woff": "font/woff",
};
const limite = 48 * 1024 ** 2;
const total = 128 * 1024 ** 2;

function formato(b: Buffer) {
  if (b.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) return "png";
  if (b[0] === 255 && b[1] === 216 && b[2] === 255) return "jpg";
  const marca = b.toString("latin1", 0, 12);
  if (/^GIF8[79]a/.test(marca)) return "gif";
  if (marca.startsWith("RIFF") && marca.endsWith("WEBP")) return "webp";
  if (marca.endsWith("ftypavif") || marca.endsWith("ftypavis")) return "avif";
  if (marca.startsWith("wOF2")) return "woff2";
  if (marca.startsWith("wOFF")) return "woff";
  return "";
}

type Modelo = { asset?: { version?: string }; scenes?: unknown[]; buffers?: { uri?: string }[]; images?: { uri?: string }[] };

/** La descripción de un glTF 2.0 con escenas (suelto o dentro de un GLB); null si no lo es. */
function leerModelo(b: Buffer, binario: boolean): Modelo | null {
  if (binario && (b.readUInt32LE(4) !== 2 || b.readUInt32LE(8) !== b.length || b.toString("ascii", 16, 20) !== "JSON")) return null;
  const json = JSON.parse(binario ? b.toString("utf8", 20, 20 + b.readUInt32LE(12)) : b.toString("utf8")) as Modelo;
  return json.asset?.version === "2.0" && json.scenes?.length ? json : null;
}

function empaquetar(json: Modelo, original: Buffer, binario: boolean) {
  const texto = Buffer.from(JSON.stringify(json));
  if (!binario) return texto;
  const cabecera = Buffer.from(original.subarray(0, 20));
  const relleno = Buffer.alloc((4 - texto.length % 4) % 4, 32);
  const listo = Buffer.concat([cabecera, texto, relleno, original.subarray(20 + original.readUInt32LE(12))]);
  listo.writeUInt32LE(listo.length, 8);
  listo.writeUInt32LE(texto.length + relleno.length, 12);
  return listo;
}

/** Sólo recursos ya recibidos por el visitante. Nunca seguimos URI de un modelo en el servidor. */
export class RecursosWeb {
  private datos = new Map<string, Buffer>();
  private salida = new Map<string, Buffer>();
  private bytes = 0;
  readonly modelos = new Map<string, string>();

  falta(url: string) {
    return /^https?:/.test(url) && !this.datos.has(url);
  }

  async recibir(r: Response) {
    const tipo = r.headers()["content-type"] ?? "";
    if (!r.ok() || this.datos.has(r.url()) || this.bytes >= total || Number(r.headers()["content-length"]) > limite) return;
    if (!/^(image|font|model|video)\//.test(tipo) && !/\.(glb|gltf|bin|woff2?|mp4|webm)(\?|$)/i.test(r.url()) && !tipo.includes("octet-stream")) return;
    const b = await r.body();
    if (b.length > limite || this.bytes + b.length > total) return;
    this.bytes += b.length;
    this.datos.set(r.url(), b);
    for (let req = r.request().redirectedFrom(); req; req = req.redirectedFrom()) this.datos.set(req.url(), b);
  }

  private guardar(b: Buffer, ext: string) {
    const nombre = "web-" + createHash("sha256").update(b).digest("hex").slice(0, 24) + "." + ext;
    this.salida.set(nombre, b);
    return "medios/" + nombre;
  }

  archivo(url: string, fuente = false) {
    const b = this.datos.get(url) ?? (url.length < 12_000_000 && /^data:image\/[^;,]+;base64,/i.test(url)
      ? Buffer.from(url.slice(url.indexOf(",") + 1), "base64") : undefined);
    if (!b) return;
    const ext = formato(b);
    if (ext && fuente === ext.startsWith("woff")) return this.guardar(b, ext);
  }

  private peliculas = new Map<string,string>();
  pelicula(b: Buffer, ext: "mp4" | "webm") {
    if (!b.length || b.length > limite || this.bytes + b.length > total) return;
    if (ext === "mp4" ? b.toString("latin1",4,8) !== "ftyp" : b.readUInt32BE(0) !== 0x1a45dfa3) return;
    this.bytes += b.length;
    return this.guardar(b,ext);
  }

  async video(url: string) {
    if (this.peliculas.has(url)) return this.peliculas.get(url);
    const b = this.datos.get(url);
    if (!b || b.length < 12) return;
    const ext = b.toString("latin1",4,8) === "ftyp" ? "mp4" : b.readUInt32BE(0) === 0x1a45dfa3 ? "webm" : null;
    if (!ext) return;
    const limpio = await imagenEnMovimiento(b,ext).catch(() => null);
    if (!limpio) return;
    this.datos.delete(url);
    this.bytes -= b.length;
    const src = this.pelicula(limpio,ext);
    if (src) this.peliculas.set(url,src);
    return src;
  }

  foto(b: Buffer) {
    if (this.bytes + b.length > total) return;
    this.bytes += b.length;
    return this.guardar(b, "png");
  }

  prepararModelos() {
    for (const [url, b] of this.datos) {
      const binario = b.toString("ascii", 0, 4) === "glTF";
      if (!binario && !/\.gltf(\?|$)/i.test(url) && !/^\s*\{/.test(b.toString("utf8", 0, 24))) continue;
      try {
        const json = leerModelo(b, binario);
        if (!json) continue;
        const listo = this.incrustar(json, url, b.length) ? empaquetar(json, b, binario) : b;
        this.modelos.set(url, this.guardar(listo, binario ? "glb" : "gltf"));
      } catch { /* La escena dibujada se conserva como imagen si falta una dependencia. */ }
    }
  }

  /** Incrusta texturas y buffers para que el visor funcione también desde el ZIP sin red. true si cambió algo. */
  private incrustar(json: Modelo, url: string, bytes: number) {
    let modificado = false;
    for (const parte of [...(json.buffers ?? []), ...(json.images ?? [])]) {
      if (!parte.uri || /^data:(image\/(png|jpeg|webp)|application\/(octet-stream|gltf-buffer));base64,/i.test(parte.uri)) continue;
      const dato = this.datos.get(new URL(parte.uri, url).href);
      if (!dato || (bytes += dato.length) > limite) throw new Error("Recurso 3D incompleto");
      const ext = formato(dato);
      const mime = ext ? "image/" + (ext === "jpg" ? "jpeg" : ext) : "application/octet-stream";
      parte.uri = "data:" + mime + ";base64," + dato.toString("base64");
      modificado = true;
    }
    return modificado;
  }

  async escribir(dir: string) {
    await fs.mkdir(dir, { recursive: true });
    for (const [nombre, datos] of this.salida) await fs.writeFile(path.join(dir, nombre), datos);
  }
}
