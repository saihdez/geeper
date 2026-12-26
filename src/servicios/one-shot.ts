/**
 * «One-shot» (/one-shot): con un clic, una imagen creada con IA se vuelve un clip continuo, sin cortes.
 *
 * El trabajo `oneshot.crear` dibuja la imagen y la anima con Wan 2.2 I2V 14B. Si se pidió música, la cadena de la cola
 * sigue con `musica.generar` y `render.entregar`. Todo queda en `build/one-shot/`: al volver a intentar, lo ya hecho
 * no se repite.
 */
import { randomInt } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { crearCarpetas } from "@/lib/almacen";
import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import { Formato } from "@/lib/esquema";
import { LIGHTNING_ACCION } from "@/lib/lightning";
import { ajustesImagen, modeloImagen, MODELOS_IMAGEN } from "@/lib/modelos-imagen";
import { SEGUNDOS_ONE_SHOT, TEXTO_ONE_SHOT } from "@/lib/one-shot";
import { correr } from "@/lib/proceso";
import { FFMPEG } from "@/lib/rutas";
import { NEGATIVO_REALISTA, PROMPT_DESENFOQUE } from "@/lib/setup-video";
import { VIDEO_LIBRE } from "@/lib/video-libre";
import { estadoModelos, generarImagenes, instalacionWan2gp, type AjustesWan2gp } from "@/lib/wan2gp";
import { filmarToma, guardarAccion, hacer, RESOLUCION_ACCION } from "./accion";
import { imagenElegida } from "./modelos-ia";
import { PedidoMusica } from "./musica-ia";
import type { ContextoPlano } from "./plano";
import { slugDe } from "./servicios";

/** En una sola línea: Wan2GP toma cada renglón como otro video. */
const Texto = z.string().trim().min(3, "Escribe qué se ve y cómo se mueve.").max(TEXTO_ONE_SHOT).transform((s) => s.replace(/\s+/g, " "));

export const PedidoOneShot = z.object({
  imagen: Texto,
  movimiento: Texto,
  formato: Formato.default("9:16"),
  segundos: z.literal(SEGUNDOS_ONE_SHOT).default(5),
  /** Sin ánimo, el video sale sin música. */
  animo: PedidoMusica.shape.animo.optional(),
});
export type PedidoOneShot = z.infer<typeof PedidoOneShot>;

/**
 * Wan 2.2 I2V hace 5 s (81 cuadros) por pasada. Para más, SVI 2 Pro (los mismos pesos y dos LoRA) sigue desde el
 * movimiento de la pasada anterior dentro de la misma corrida: no hay empalme. 157 cuadros es lo que entra en dos.
 */
export function ajustesLargo(segundos: number): AjustesWan2gp {
  if (segundos <= 5) return {};
  return { model_type: "i2v_2_2_svi2pro", video_length: Math.min(segundos * 16 + 1, 157), sliding_window_size: 81, sliding_window_overlap: 4 };
}

export const promptOneShot = (movimiento: string) =>
  `${movimiento.replace(/[.\s]+$/, "")}. One single continuous shot with no cuts, smooth and realistic camera movement at natural real-time speed, ${PROMPT_DESENFOQUE}, real footage`;

/** El que eligió la persona para sus videos; si no, FLUX 3, y si no está bajado, el primero que ya esté en el equipo. */
async function modeloDeImagen(): Promise<string> {
  const elegido = await imagenElegida("imagen-video");
  if (elegido && !modeloImagen(elegido).nube) return elegido;
  const estado = estadoModelos(instalacionWan2gp(), MODELOS_IMAGEN);
  const listos = MODELOS_IMAGEN.filter((m) => !m.nube && estado[m.id] === "listo").map((m) => m.id);
  return listos.includes("flux3") ? "flux3" : (listos[0] ?? "flux3");
}

/** Crea el proyecto y lo pone en la fila; con música, la canción y el video final siguen solos. */
export async function pedirOneShot(pedido: PedidoOneShot) {
  const modelo = await modeloDeImagen();
  const slug = slugDe(pedido.imagen);
  await crearCarpetas(slug);
  const p = await db.proyecto.create({
    data: { slug, nombre: pedido.imagen.slice(0, 120), tema: pedido.imagen, formato: pedido.formato, plantilla: VIDEO_LIBRE, estado: "generando" },
  });
  await encolar(p.id, "oneshot.crear", { pedido, modelo, cadena: pedido.animo ? ["musica.generar", "render.entregar"] : [] });
  return p;
}

/** El trabajo «oneshot.crear» completo (usa la GPU). */
export async function crearOneShot(ctx: ContextoPlano, proyectoId: string, pedido: PedidoOneShot, modelo: string, alEmpezar: (etapa: string, avance: number) => Promise<void>) {
  const dir = path.join(ctx.dir, "build", "one-shot");
  await fs.mkdir(dir, { recursive: true });

  const imagen = path.join(dir, "imagen.png");
  await alEmpezar("Dibujando la imagen", 0.02);
  await hacer(imagen, async (parcial) => {
    const [ruta] = await generarImagenes({ ...ctx, instalacion: instalacionWan2gp(), ajustes: ajustesImagen(modelo, pedido.imagen, pedido.formato, randomInt(1_000_000_000)), dirCorrida: path.join(dir, "imagen") });
    await correr(FFMPEG, ["-v", "error", "-y", "-i", ruta!, "-frames:v", "1", parcial]);
  });

  await alEmpezar("Animando la imagen", 0.15);
  const prompt = promptOneShot(pedido.movimiento);
  const ruta = await filmarToma(ctx, {
    dir, n: 1, prompt, formato: pedido.formato, imagen, segundos: pedido.segundos, modelos: ["i2v"],
    negativo: `${NEGATIVO_REALISTA}, scene cut, jump cut, camera shake`,
    i2v: { ...LIGHTNING_ACCION, resolution: RESOLUCION_ACCION[pedido.formato], ...ajustesLargo(pedido.segundos) },
  });

  await alEmpezar("Guardando el video", 0.95);
  return guardarAccion(ctx, proyectoId, pedido, [{ ruta, prompt, licencia: `imagen de inicio: ${modeloImagen(modelo).licencia}` }], "One-shot");
}
