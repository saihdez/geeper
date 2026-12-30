import { createHash, randomBytes } from "node:crypto";
import { createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { exigirEspacio } from "./espacio";
import { anotarDuracion } from "./grabacion-pantalla";
import { dirDatos } from "./rutas";

const VIDEO = new Set([".mp4", ".mov", ".mkv", ".webm", ".m4v", ".avi", ".ts", ".flv"]);

/**
 * Guarda en ~/geeper-data/_subidos/ el video que llega como cuerpo del pedido (en flujo: no se carga en memoria) y
 * devuelve su ruta. El mismo archivo subido dos veces queda una sola vez.
 */
export async function guardarSubido(req: Request, nombrePedido: string, o: { maxGb: number; muyGrande: string }): Promise<string> {
  const nombre = path.basename(nombrePedido).trim();
  const ext = path.extname(nombre).toLowerCase();
  if (!VIDEO.has(ext)) throw new Error(`Ese archivo no parece un video (${ext || "sin extensión"}). Sirven MP4, MOV, MKV, WEBM…`);
  const largo = Number(req.headers.get("content-length") ?? 0);
  if (largo > o.maxGb * 1024 ** 3) throw new Error(o.muyGrande);
  if (!req.body) throw new Error("No llegó el archivo");
  const dir = path.join(dirDatos(), "_subidos");
  await fs.mkdir(dir, { recursive: true });
  // Antes de recibir el archivo (DSC-05): si no cabe con la reserva, se dice y no se llena el disco.
  if (largo > 0) await exigirEspacio(dir, largo, "subir este video");
  const seguro = nombre.replace(/[^\p{L}\p{N}._ -]+/gu, "_").replace(/^\.+/, "").slice(0, 80) || `video${ext}`;
  const tmp = path.join(dir, `.subiendo-${randomBytes(4).toString("hex")}`);
  const hash = createHash("sha1");
  let recibido = 0;
  try {
    const entrada = Readable.fromWeb(req.body as import("node:stream/web").ReadableStream);
    entrada.on("data", (b: Buffer) => { recibido += b.length; hash.update(b); });
    await pipeline(entrada, createWriteStream(tmp));
    // Un archivo cortado se guarda sin error y falla después, sin que se entienda por qué.
    if (recibido < largo) throw new Error("llegó incompleto");
  } catch (e) {
    await fs.rm(tmp, { force: true });
    throw new Error(`La subida se cortó: ${(e as Error).message}`);
  }
  const final = path.join(dir, `${hash.digest("hex").slice(0, 8)}-${seguro}`);
  await fs.rename(tmp, final);
  await anotarDuracion(final);
  return final;
}
