/**
 * Dibujar imágenes en una Mac, sin Docker ni tarjeta NVIDIA: Z-Image Turbo (Apache 2.0) con stable-diffusion.cpp (MIT)
 * sobre la gráfica de Apple. Lo usa el generador de videos propio (src/servicios/generador-propio.ts). La primera vez baja
 * unos 6,7 GB, con versión y huella fijadas; una descarga cortada sigue donde quedó. Ver DECISIONES §158.
 */
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Formato } from "./esquema";
import { ACABADO_IMAGEN } from "./modelos-imagen";
import { correr, type Registro } from "./proceso";
import { ESTUDIO, MPT_DIR, PYTHON_VOZ } from "./rutas";

export const DIR_IMAGEN_LOCAL = path.join(ESTUDIO, "imagen-local");
export interface Pieza { url: string; bytes: number; sha256: string; archivo: string }

const hf = (repo: string, revision: string, archivo: string) => `https://huggingface.co/${repo}/resolve/${revision}/${archivo}`;
export const MOTOR: Pieza = {
  url: "https://github.com/leejet/stable-diffusion.cpp/releases/download/master-1352-400a530/sd-master-400a530-bin-Darwin-macOS-26.7.3-arm64.zip",
  bytes: 49_982_121, sha256: "102e391f5a3cebfba1c31aa78d00bf3f26a6f5fcb013e5100797234af396a904", archivo: "motor.zip",
};
export const PESOS = {
  difusion: {
    url: hf("leejet/Z-Image-Turbo-GGUF", "c61c0e422dc8b541b7548cf33a4ef8302b0f8085", "z_image_turbo-Q4_K.gguf"),
    bytes: 3_864_250_304, sha256: "14b375ab4f226bc5378f68f37e899ef3c2242b8541e61e2bc1aff40976086fbd", archivo: "modelos/z_image_turbo-Q4_K.gguf",
  },
  texto: {
    url: hf("unsloth/Qwen3-4B-Instruct-2507-GGUF", "a06e946bb6b655725eafa393f4a9745d460374c9", "Qwen3-4B-Instruct-2507-Q4_K_M.gguf"),
    bytes: 2_497_281_120, sha256: "3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597", archivo: "modelos/Qwen3-4B-Instruct-2507-Q4_K_M.gguf",
  },
  vae: {
    url: hf("Comfy-Org/z_image_turbo", "6fc90a3b1b653e935a0d175e260736de25b84df5", "split_files/vae/ae.safetensors"),
    bytes: 335_304_388, sha256: "afc8e28272cd15db3919bacdb6918ce9c1ed22e96cb12c4d5ed0fba823529e38", archivo: "modelos/ae.safetensors",
  },
} satisfies Record<string, Pieza>;

const enCasa = (dir: string, p: Pieza) => path.join(dir, p.archivo);
const programa = (dir: string) => path.join(dir, "motor", "sd-cli");
const faltan = (dir: string) => [...(existsSync(programa(dir)) ? [] : [MOTOR]), ...Object.values(PESOS).filter((p) => !existsSync(enCasa(dir, p)))];

/** Sólo donde se midió: Mac con chip de Apple y 16 GB. Con menos memoria, la computadora se queda sin aire. */
export const imagenLocalPosible = (sistema = `${process.platform}-${process.arch}`, memoria = os.totalmem()) => sistema === "darwin-arm64" && memoria >= 15e9;
export const imagenLocalLista = (dir = DIR_IMAGEN_LOCAL) => faltan(dir).length === 0;

async function huella(archivo: string): Promise<string> {
  const h = createHash("sha256");
  for await (const d of createReadStream(archivo)) h.update(d as Buffer);
  return h.digest("hex");
}

/** Baja una pieza a `destino`. Un corte (o la tapa cerrada) no la empieza de cero: sigue desde lo que ya está en el disco. */
export async function bajarPieza(p: Pick<Pieza, "url" | "sha256">, destino: string, avance: (bytes: number) => void, signal?: AbortSignal, intentos = 6, pausa = 3000): Promise<void> {
  const parte = `${destino}.parte`;
  await fs.mkdir(path.dirname(destino), { recursive: true });
  for (let n = 1; ; n++) {
    // Una conexión muda (la computadora se durmió) se corta y se retoma.
    const muda = new AbortController();
    let reloj = setTimeout(() => muda.abort(), 60_000);
    try {
      let van = (await fs.stat(parte).catch(() => null))?.size ?? 0;
      const r = await fetch(p.url, { headers: van ? { range: `bytes=${van}-` } : {}, signal: AbortSignal.any([muda.signal, ...(signal ? [signal] : [])]) });
      // 416: ya estaba entera.
      if (r.status !== 416) {
        if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
        if (r.status !== 206) van = 0;
        const cuerpo = Readable.fromWeb(r.body as import("node:stream/web").ReadableStream<Uint8Array>);
        cuerpo.on("data", (d: Buffer) => {
          clearTimeout(reloj);
          reloj = setTimeout(() => muda.abort(), 60_000);
          avance(van += d.length);
        });
        await pipeline(cuerpo, createWriteStream(parte, { flags: van ? "a" : "w" }));
      } else await r.body?.cancel();
      break;
    } catch (e) {
      if (signal?.aborted) throw e;
      if ((e as NodeJS.ErrnoException).code === "ENOSPC") throw new Error("No hay espacio en el disco para terminar la descarga.");
      if (n >= intentos) throw new Error("La descarga se cortó. Revisa tu internet y pulsa «Volver a intentar»: sigue donde quedó.");
      await new Promise((ok) => setTimeout(ok, pausa));
    } finally {
      clearTimeout(reloj);
    }
  }
  if ((await huella(parte)) !== p.sha256) {
    await fs.rm(parte, { force: true });
    throw new Error("Una descarga llegó dañada. Pulsa «Volver a intentar».");
  }
  await fs.rename(parte, destino);
}

/** Deja listo lo que falte. No hace nada si ya está. */
export async function prepararImagenLocal(avance: (fraccion: number) => void, signal?: AbortSignal, dir = DIR_IMAGEN_LOCAL): Promise<void> {
  const piezas = faltan(dir);
  if (!piezas.length) return;
  await fs.mkdir(dir, { recursive: true });
  const total = piezas.reduce((s, p) => s + p.bytes, 0);
  const disco = await fs.statfs(dir);
  if (disco.bavail * disco.bsize < total + 5e9) throw new Error(`Faltan unos ${Math.ceil((total + 5e9) / 1e9)} GB libres en el disco para preparar las imágenes.`);
  let listos = 0;
  for (const p of piezas) {
    await bajarPieza(p, enCasa(dir, p), (b) => avance((listos + b) / total), signal);
    listos += p.bytes;
    if (p !== MOTOR) continue;
    const zip = enCasa(dir, p);
    const nuevo = path.join(dir, "motor.nuevo");
    await fs.rm(nuevo, { recursive: true, force: true });
    await fs.mkdir(nuevo);
    await correr("/usr/bin/tar", ["-xf", zip, "-C", nuevo], { signal });
    await fs.rm(path.join(dir, "motor"), { recursive: true, force: true });
    await fs.rename(nuevo, path.join(dir, "motor"));
    await fs.rm(zip, { force: true });
  }
}

/** Donde está el generador del estudio (la PC del dueño), manda ése aunque esté apagado. */
export const hayGeneradorPropio = (): boolean => !existsSync(MPT_DIR) && imagenLocalPosible() && existsSync(PYTHON_VOZ);

/**
 * Lo justo para que el video, con el mayor acercamiento de `conPaseo`, no estire nada a más del doble (qc.ts lo rechaza por
 * borroso). Más grande tarda mucho más y no se nota.
 */
export const TAMANO: Record<Formato, [number, number]> = { "9:16": [688, 1216], "16:9": [1216, 688], "1:1": [688, 688] };

export const argsImagen = (prompt: string, formato: Formato, semilla: number, salida: string, dir = DIR_IMAGEN_LOCAL): string[] => [
  "--diffusion-model", enCasa(dir, PESOS.difusion), "--vae", enCasa(dir, PESOS.vae), "--llm", enCasa(dir, PESOS.texto),
  "--cfg-scale", "1.0", "--steps", "6", "--attn-type", "flash",
  "-W", String(TAMANO[formato][0]), "-H", String(TAMANO[formato][1]), "-s", String(semilla),
  "-p", `${prompt}. ${ACABADO_IMAGEN}`, "-o", salida,
];

/** Dibuja una imagen. Quien llama ya tiene el turno de la tarjeta (gpu.ts). */
export async function dibujarLocal(o: { prompt: string; formato: Formato; semilla: number; salida: string; signal?: AbortSignal; log?: Registro }): Promise<void> {
  // Se escribe aparte: una imagen a medias no puede pasar por terminada al retomar.
  const tmp = `${o.salida}.tmp.png`;
  await fs.rm(tmp, { force: true });
  await correr(programa(DIR_IMAGEN_LOCAL), argsImagen(o.prompt, o.formato, o.semilla, tmp), { signal: o.signal, timeout: 20 * 60_000 });
  if (!((await fs.stat(tmp).catch(() => null))?.size ?? 0)) throw new Error("La imagen no se pudo dibujar.");
  await fs.rename(tmp, o.salida);
}
