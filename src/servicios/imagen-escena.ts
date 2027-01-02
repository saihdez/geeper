/**
 * Imagen de una escena con IA, en esta PC: **crear** una nueva desde una descripción (Z-Image Turbo,
 * Apache-2.0) o **retocar** la que se ve con una instrucción («que sea de noche», «quita el cartel»; Qwen
 * Image Edit 2511 con su acelerador Lightning de 4 pasos, Apache-2.0). Son los mismos modelos de Avatares
 * dentro de Wan2GP, así que no bajan pesos nuevos. Es lo local del «Image Studio» de Open-Generative-AI,
 * que allí pasa por una nube de pago (HEREDADO.md).
 *
 * Para crear se puede elegir otro modelo de imagen (modelos-imagen.ts: Qwen Image 2512, HiDream…), con el
 * selector de la tarea «imagen-escena»; retocar siempre usa Qwen Image Edit.
 *
 * Los dos modelos leen español (su codificador de texto es Qwen), como en Avatares: no hace falta traducir.
 * La imagen nueva reemplaza el visual de la escena en una versión nueva («Historial» la deshace); después
 * se puede animar con «Animar esta escena con IA».
 */
import { randomInt } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { describirAsset, guardarEncima, leerGuardado, registrarAssetsEnDb } from "@/lib/almacen";
import { sha256Archivo } from "@/lib/archivos";
import { LICENCIA_RETOQUE, LORA_RETOQUE, LICENCIA_RETRATO, MODELO_RETOQUE, MODELO_RETRATO } from "@/lib/avatares";
import { reemplazarVisual } from "@/lib/ediciones";
import { imagenElegida } from "./modelos-ia";
import { ajustesImagen, modeloImagen } from "@/lib/modelos-imagen";
import type { Formato, Proyecto } from "@/lib/esquema";
import { escenasEnLinea } from "@/lib/linea";
import type { Contexto } from "@/lib/pasos";
import { dibujarNube } from "./nvidia-visual";
import { buscarEscena, imagenDeEscena } from "./plano";
import { correr } from "@/lib/proceso";
import { FFMPEG } from "@/lib/rutas";
import { generarImagenes, instalacionWan2gp, probarWan2gp, type AjustesWan2gp, type Avance } from "@/lib/wan2gp";

export const MAX_TEXTO_IMAGEN = 400;

/** Del tamaño del video, en múltiplos de 16 (unos 1,4 MP: Z-Image rinde bien hasta ~2 MP). */
export const RESOLUCION_IMAGEN: Record<Formato, string> = { "9:16": "896x1600", "16:9": "1600x896", "1:1": "1280x1280" };

/** Lo que se suma siempre al crear: que se vea como una toma de video y sin letras (los textos los pone Geeper). */
const ACABADO = "fotografía cinematográfica de alta calidad, nítida, composición limpia, sin texto, sin letras, sin marcas de agua";

export const PedidoImagenEscena = z.object({
  modo: z.enum(["crear", "retocar"]),
  texto: z.string().trim().min(3, "Escribe qué imagen quieres o qué cambiarle.").max(MAX_TEXTO_IMAGEN),
  semilla: z.number().int().min(0).max(2_147_483_647).optional(),
});
export type PedidoImagenEscena = z.infer<typeof PedidoImagenEscena>;

export function ajustesImagenEscena(pedido: PedidoImagenEscena, formato: Formato, referencia?: string, modelo?: string | null): AjustesWan2gp {
  const semilla = pedido.semilla ?? randomInt(2_147_483_647);
  const resolution = RESOLUCION_IMAGEN[formato];
  if (pedido.modo === "crear" && modelo) return ajustesImagen(modelo, pedido.texto, formato, semilla);
  if (pedido.modo === "crear") return { model_type: MODELO_RETRATO, image_mode: 1, prompt: `${pedido.texto}. ${ACABADO}`, resolution, batch_size: 1, seed: semilla };
  if (!referencia) throw new Error("Falta la imagen de la escena para retocarla.");
  return {
    model_type: MODELO_RETOQUE,
    image_mode: 1,
    // Que cambie sólo lo pedido: el resto de la toma (encuadre, personas, estilo) se queda igual.
    prompt: `${pedido.texto}. Mantén igual todo lo demás: el encuadre, las personas, la luz y el estilo de la imagen.`,
    resolution,
    video_prompt_type: "KI",
    image_refs: [referencia],
    batch_size: 1,
    activated_loras: [LORA_RETOQUE],
    loras_multipliers: "1",
    num_inference_steps: 4,
    guidance_scale: 1,
    seed: semilla,
  };
}

export interface ContextoImagen extends Contexto {
  signal?: AbortSignal;
  alAvanzar?: (a: Avance) => void;
}

const dirCorrida = (dir: string, escena: string) => path.join(dir, "build", "imagenes", `${escena}-${new Date().toISOString().replace(/[:.]/g, "-")}`);

/**
 * Pone la imagen como visual de la escena sobre `base` (la versión de ahora). Lanza si la escena ya no
 * está o si su visual cambió mientras se dibujaba (no se pisa el cambio de la persona).
 */
export function ponerImagen(base: Proyecto, escena: string, numero: number, asset: Parameters<typeof reemplazarVisual>[2], visualDe: string): Proyecto {
  const es = escenasEnLinea(base).find((x) => x.escena.id === escena);
  if (!es) throw new Error(`Mientras se dibujaba se quitó la escena ${numero}: la imagen nueva no se puso.`);
  if (es.visual.asset !== visualDe) throw new Error(`Mientras se dibujaba cambiaste la imagen de la escena ${numero}: la nueva no se puso para no borrar tu cambio.`);
  return reemplazarVisual(base, escena, asset);
}

/** Dibuja la imagen (usa toda la GPU) y la pone en la escena, en una versión nueva. */
export async function generarImagenEscena(ctx: ContextoImagen, proyectoId: string, p: Proyecto, escena: string, pedido: PedidoImagenEscena) {
  const guardada = await leerGuardado(proyectoId);
  const es = buscarEscena(p, escena);
  const numero = es.indice + 1;
  const corrida = dirCorrida(ctx.dir, es.escena.id);
  const referencia = pedido.modo === "retocar" ? await imagenDeEscena(ctx.dir, p, es.escena.id, corrida) : undefined;
  const modelo = pedido.modo === "crear" ? await imagenElegida("imagen-escena") : null;
  const ajustes = ajustesImagenEscena(pedido, p.formato, referencia, modelo);
  ctx.log(`Escena ${numero}: ${pedido.modo === "crear" ? "imagen nueva" : "retoque"} con ${ajustes.model_type}, ${ajustes.resolution}. Prompt: ${ajustes.prompt}`);
  const visualDe = es.visual.asset;
  const nube = modelo ? modeloImagen(modelo).nube : undefined;
  let img: string | undefined;
  if (nube) {
    await fs.mkdir(corrida, { recursive: true });
    ctx.log("Dibujando por internet en los servidores de NVIDIA (no usa la tarjeta).");
    img = await dibujarNube(nube, String(ajustes.prompt), p.formato, path.join(corrida, "nube.jpg"), ctx.signal);
  } else [img] = await generarImagenes({ instalacion: instalacionWan2gp(), ajustes, dirCorrida: corrida, signal: ctx.signal, log: ctx.log, alAvanzar: ctx.alAvanzar });
  if (!img) throw new Error("Wan2GP terminó sin dejar la imagen.");
  const png = path.join(corrida, "imagen.png");
  if (path.extname(img).toLowerCase() === ".png") await fs.copyFile(img, png);
  else await correr(FFMPEG, ["-v", "error", "-y", "-i", img, png]);
  const id = `img-${(await sha256Archivo(png)).slice(0, 12)}`;
  const ruta = `assets/${id}.png`;
  await fs.copyFile(png, path.join(ctx.dir, ruta));
  const asset = await describirAsset(ctx.dir, ruta, {
    id,
    tipo: "imagen",
    source: "wan",
    licencia: modelo ? modeloImagen(modelo).licencia : pedido.modo === "crear" ? LICENCIA_RETRATO : LICENCIA_RETOQUE,
    regenerar: { motor: nube ? "nvidia" : "wan2gp", modelo: ajustes.model_type, modo: pedido.modo, texto: pedido.texto, ajustes, imagenDe: pedido.modo === "retocar" ? visualDe : null },
  });
  let final = p;
  const nota = pedido.modo === "crear" ? `Escena ${numero}: imagen nueva con IA` : `Escena ${numero}: imagen retocada («${pedido.texto.slice(0, 60)}»)`;
  const version = await guardarEncima(proyectoId, nota, (base) => (final = ponerImagen(base, es.escena.id, numero, asset, visualDe)), { guardada, copia: p });
  await registrarAssetsEnDb(proyectoId, final);
  return { version, asset: id, escena: es.escena.id };
}

/** Valida con `wgp.py --dry-run` (sin GPU ni descargas). */
export async function probarImagenEscena(dir: string, p: Proyecto, escena: string, pedido: PedidoImagenEscena) {
  const es = buscarEscena(p, escena);
  const corrida = dirCorrida(dir, es.escena.id);
  const referencia = pedido.modo === "retocar" ? await imagenDeEscena(dir, p, es.escena.id, corrida) : undefined;
  const modelo = pedido.modo === "crear" ? await imagenElegida("imagen-escena") : null;
  if (modelo && modeloImagen(modelo).nube) return { ok: true, mensaje: "Por internet: NVIDIA no tiene prueba en seco." };
  return probarWan2gp(instalacionWan2gp(), ajustesImagenEscena(pedido, p.formato, referencia, modelo), corrida);
}
