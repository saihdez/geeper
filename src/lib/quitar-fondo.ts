/**
 * Quitar el fondo de una foto: BiRefNet lite (MIT, Zheng et al.; exportado a ONNX por onnx-community) con
 * onnxruntime en CPU desde el venv `geeper-clips` (el mismo de las caras y de la profundidad). No usa la
 * tarjeta de video. Modelo fijado a una revisión de Hugging Face y comprobado por tamaño y SHA-256, como el
 * de profundidad.
 */
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import { existe, rutaTemporal } from "./archivos";
import { PYTHON_CARAS } from "./caras";
import { correr, type Registro } from "./proceso";
import { dirDatos, RAIZ_REPO } from "./rutas";

export const BIREFNET = {
  id: "birefnet-lite",
  url: "https://huggingface.co/onnx-community/BiRefNet_lite-ONNX/resolve/de15b22ba131738a16dff04aab8bdf8dc32e3ac1/onnx/model.onnx",
  archivo: "birefnet_lite.onnx",
  tamano: 224_005_088,
  sha256: "5600024376f572a557870a5eb0afb1e5961636bef4e1e22132025467d0f03333",
  licencia: "MIT (BiRefNet lite, Zheng et al.; exportado a ONNX por onnx-community)",
} as const;

export const rutaModeloFondo = () => path.join(dirDatos(), "modelos", BIREFNET.archivo);

/** ¿Ya está el modelo en disco? (sin leerlo entero). */
export async function hayModeloFondo(): Promise<boolean> {
  const ruta = rutaModeloFondo();
  return (await existe(ruta)) && (await fs.stat(ruta)).size === BIREFNET.tamano;
}

/** Deja el modelo en disco (224 MB, una sola vez), comprobado. Devuelve la ruta. */
export async function asegurarModeloFondo(log?: Registro, signal?: AbortSignal): Promise<string> {
  const ruta = rutaModeloFondo();
  if (await hayModeloFondo()) return ruta;
  await fs.mkdir(path.dirname(ruta), { recursive: true });
  log?.(`Descargando el modelo para quitar fondos (${Math.round(BIREFNET.tamano / 1e6)} MB, ${BIREFNET.licencia.split(" (")[0]}), sólo la primera vez`);
  const r = await fetch(BIREFNET.url, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20 * 60_000)]) : AbortSignal.timeout(20 * 60_000) });
  if (!r.ok || !r.body) throw new Error(`No pude descargar el modelo para quitar fondos: HTTP ${r.status}`);
  const tmp = rutaTemporal(ruta);
  const hash = createHash("sha256");
  const cuerpo = Readable.fromWeb(r.body as import("node:stream/web").ReadableStream<Uint8Array>);
  cuerpo.on("data", (d: Buffer) => hash.update(d));
  try {
    await pipeline(cuerpo, createWriteStream(tmp));
  } catch (e) {
    await fs.rm(tmp, { force: true });
    throw e;
  }
  if (hash.digest("hex") !== BIREFNET.sha256 || (await fs.stat(tmp)).size !== BIREFNET.tamano) {
    await fs.rm(tmp, { force: true });
    throw new Error("El modelo para quitar fondos no coincide con el fijado; lo descarté (puede ser la red: prueba de nuevo).");
  }
  await fs.rename(tmp, ruta);
  return ruta;
}

export const InfoFondo = z.object({
  ancho: z.number().int().positive(),
  alto: z.number().int().positive(),
  /** Qué parte de la foto quedó (0 a 1). Casi 0: no encontró nada delante; casi 1: no encontró fondo. */
  cubre: z.number().min(0).max(1),
});
export type InfoFondo = z.infer<typeof InfoFondo>;

/** Quita el fondo de `foto` y deja un PNG con transparencia en `salida`. Unos segundos en CPU. */
export async function quitarFondo(foto: string, salida: string, op: { log?: Registro; signal?: AbortSignal; python?: string } = {}): Promise<InfoFondo> {
  const modelo = await asegurarModeloFondo(op.log, op.signal);
  const r = await correr(op.python ?? PYTHON_CARAS, ["-I", path.join(RAIZ_REPO, "py", "quitar_fondo.py"), modelo, foto, salida], { signal: op.signal, timeout: 5 * 60_000, permitirFallo: true });
  if (r.codigo !== 0) {
    if (/No module named '(onnxruntime|cv2|numpy)'/.test(r.stderr)) throw new Error("Falta una pieza del estudio para quitar fondos: Sistema → «Preparar el estudio».");
    throw new Error(`No pude quitar el fondo (${(r.stderr || r.stdout).trim().split("\n").pop()?.slice(0, 200)}).`);
  }
  return InfoFondo.parse(JSON.parse(r.stdout.trim().split("\n").pop()!));
}
