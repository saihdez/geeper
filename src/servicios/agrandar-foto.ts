/**
 * «Que se vea más nítida y grande»: SeedVR2 (Apache-2.0) en ComfyUI, con toda la tarjeta. El pedido sale de la plantilla
 * oficial `utility_seedvr2_3b_int8_upscale_image`; el tamaño lo pone ffmpeg antes, con un tope para que quepa en la tarjeta.
 */
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { COMFYUI_DIR, faltaComfyui, salidasDeHistorial } from "@/lib/comfyui";
import type { GrafoApi, ModeloFoto3d } from "@/lib/foto3d-grafos";
import { correr } from "@/lib/proceso";
import { FFMPEG } from "@/lib/rutas";
import { bajarModelosFaltantes, ejecutarEnComfyui, type Avanzar, type ContextoWorkflow } from "@/lib/workflows";
import type { PiezasFoto3d } from "./foto3d";

const REPO = "https://huggingface.co/Comfy-Org/SeedVR2/resolve/a31b4bb015e3c4c5e0f518cfbe071c808e3929ce";
const modelo = (carpeta: string, nombre: string, bytes: number): ModeloFoto3d => ({ nombre, carpeta, bytes, url: `${REPO}/${carpeta}/${nombre}` });
const RED = modelo("diffusion_models", "seedvr2_3b_int8_convrot.safetensors", 3_458_259_704);
const VAE = modelo("vae", "seedvr2_ema_vae_fp16.safetensors", 501_324_814);

/** El lado más largo que se le pide al modelo. */
export const LADO_MAXIMO = 3072;
export const sePuedeAgrandar = () => !faltaComfyui(COMFYUI_DIR);

/** El doble, hasta el tope; una foto que ya lo pasa se arregla a ese tamaño y vuelve al suyo: nunca sale más chica. */
export function medidasAgrandar(ancho: number, alto: number) {
  const lado = Math.max(ancho, alto);
  const a = (meta: number) => ({ ancho: Math.max(2, Math.round((ancho * meta) / lado)), alto: Math.max(2, Math.round((alto * meta) / lado)) });
  return { trabajo: a(Math.min(lado * 2, LADO_MAXIMO)), final: a(Math.max(lado, Math.min(lado * 2, LADO_MAXIMO))) };
}

export function grafoAgrandar(imagen: string, semilla: number, prefijo: string): GrafoApi {
  const mosaico = { tile_size: 512, overlap: 128, temporal_size: 4096, temporal_overlap: 8 };
  return {
    foto: { class_type: "LoadImage", inputs: { image: imagen } },
    preparada: { class_type: "SeedVR2Preprocess", inputs: { resized_images: ["foto", 0] } },
    vae: { class_type: "VAELoader", inputs: { vae_name: VAE.nombre } },
    latente: { class_type: "VAEEncodeTiled", inputs: { ...mosaico, pixels: ["preparada", 0], vae: ["vae", 0] } },
    modelo: { class_type: "UNETLoader", inputs: { unet_name: RED.nombre, weight_dtype: "default" } },
    cond: { class_type: "SeedVR2Conditioning", inputs: { model: ["modelo", 0], vae_conditioning: ["latente", 0] } },
    muestra: { class_type: "KSampler", inputs: { seed: semilla, steps: 1, cfg: 1, sampler_name: "euler", scheduler: "simple", denoise: 1, model: ["modelo", 0], positive: ["cond", 0], negative: ["cond", 1], latent_image: ["latente", 0] } },
    imagen: { class_type: "VAEDecodeTiled", inputs: { ...mosaico, samples: ["muestra", 0], vae: ["vae", 0] } },
    // «lab» conserva los colores de la foto.
    lista: { class_type: "SeedVR2PostProcessing", inputs: { images: ["imagen", 0], original_resized_images: ["foto", 0], color_correction_method: "lab" } },
    guardar: { class_type: "SaveImage", inputs: { filename_prefix: prefijo, images: ["lista", 0] } },
  };
}

const escalar = (de: string, a: string, m: { ancho: number; alto: number }) =>
  correr(FFMPEG, ["-v", "error", "-y", "-i", de, "-frames:v", "1", "-vf", `scale=${m.ancho}:${m.alto}:flags=lanczos,format=rgb24`, a]);

export async function agrandarFoto(
  ctx: ContextoWorkflow, id: string, foto: { ruta: string; ancho: number; alto: number }, semilla: number, salida: string,
  piezas: PiezasFoto3d = { bajar: bajarModelosFaltantes, ejecutar: ejecutarEnComfyui, dir: COMFYUI_DIR },
): Promise<void> {
  const avanzar: Avanzar = (etapa, avance) => ctx.avanzar?.({ etapa, avance });
  await piezas.bajar(ctx, [RED, VAE], RED.bytes + VAE.bytes, avanzar);
  const imagen = `geeper-agrandar-${id}.png`;
  const entrada = path.join(piezas.dir, "input", imagen);
  const m = medidasAgrandar(foto.ancho, foto.alto);
  let hecha: string | undefined;
  try {
    await fs.mkdir(path.dirname(entrada), { recursive: true });
    await escalar(foto.ruta, entrada, m.trabajo);
    ctx.log(`Más nítida: SeedVR2, de ${foto.ancho}x${foto.alto} a ${m.final.ancho}x${m.final.alto}`);
    const historial = await piezas.ejecutar(ctx, { id, nombre: "foto más nítida", pedido: async () => grafoAgrandar(imagen, semilla, `geeper-agrandar-${id}`) }, avanzar);
    const s = salidasDeHistorial(historial).find((x) => /\.png$/i.test(x.archivo));
    hecha = s && path.join(piezas.dir, s.carpeta, s.subcarpeta, s.archivo);
    if (!hecha || !existsSync(hecha)) throw new Error("No salió la foto mejorada. Prueba otra vez o con una foto más chica.");
    await escalar(hecha, salida, m.final);
  } finally {
    await fs.rm(entrada, { force: true }).catch(() => {});
    if (hecha) await fs.rm(hecha, { force: true }).catch(() => {});
  }
}
