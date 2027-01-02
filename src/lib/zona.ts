/**
 * Rellenar una zona de una foto (quitar algo, cambiarlo o ampliar los bordes) sin tocar el resto: py/zona.py
 * prepara el recorte y la máscara, el modelo rellena, y se pega sólo dentro de la zona. Preparar y pegar van
 * con el procesador.
 */
import path from "node:path";
import { z } from "zod";
import { LORA_RETOQUE, MODELO_RETOQUE } from "./avatares";
import { PYTHON_CARAS } from "./caras";
import { correr } from "./proceso";
import { RAIZ_REPO } from "./rutas";
import type { AjustesWan2gp } from "./wan2gp";

const SCRIPT = path.join(RAIZ_REPO, "py", "zona.py");
const Preparada = z.object({ ancho: z.number().int().positive(), alto: z.number().int().positive() });

async function zonaPy(args: string[]): Promise<string> {
  const r = await correr(PYTHON_CARAS, ["-I", SCRIPT, ...args], { permitirFallo: true });
  // El último renglón de un SystemExit ya está escrito para la persona.
  if (r.codigo !== 0) throw new Error(r.stderr.trim().split("\n").at(-1) || "No pude preparar la foto.");
  return r.stdout;
}

/** `zona`: la ruta de la máscara (blanco = cambiar) o la forma a la que ampliar («9:16»). */
export async function prepararZona(foto: string, carpeta: string, zona: string) {
  const { ancho, alto } = Preparada.parse(JSON.parse(await zonaPy(["preparar", foto, carpeta, zona])));
  return { recorte: path.join(carpeta, "recorte.png"), mascara: path.join(carpeta, "mascara.png"), resolucion: `${ancho}x${alto}` };
}

export const pegarZona = (carpeta: string, resultado: string, salida: string) => zonaPy(["pegar", carpeta, resultado, salida]);

/** Qwen Image Edit en su modo de rellenar: pinta la zona de verde y su acelerador la reemplaza entera. */
export const ajustesZona = (z: { recorte: string; mascara: string; resolucion: string }, prompt: string, cantidad: number, semilla: number): AjustesWan2gp => ({
  model_type: MODELO_RETOQUE,
  image_mode: 2,
  model_mode: 1,
  prompt,
  resolution: z.resolucion,
  video_prompt_type: "VAG",
  image_guide: z.recorte,
  image_mask: z.mascara,
  denoising_strength: 1,
  masking_strength: 1,
  batch_size: cantidad,
  activated_loras: [LORA_RETOQUE],
  loras_multipliers: "1",
  num_inference_steps: 4,
  guidance_scale: 1,
  seed: semilla,
});
