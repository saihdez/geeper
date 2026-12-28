/**
 * «Tu foto en video» (/foto-a-video), dos caminos con las piezas de «One-shot» y «Video de modelo»:
 * - producto: de la foto salen tres tomas en un lugar bonito (Qwen Edit) y cada una se anima (Wan 2.2 I2V 14B).
 * - transicion: Wan imagina lo que pasa entre la primera foto y la última.
 * Si se pidió música, siguen `musica.generar` y `render.entregar`. Todo queda en `build/foto-video/`: al volver a
 * intentar, lo ya hecho no se repite.
 */
import { randomInt } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { crearCarpetas } from "@/lib/almacen";
import { ajustesEdicion, LICENCIA_RETOQUE } from "@/lib/avatares";
import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import type { Formato } from "@/lib/esquema";
import { LUGARES_FOTO, type PedidoFotoVideo } from "@/lib/foto-video";
import { LIGHTNING_ACCION } from "@/lib/lightning";
import { correr } from "@/lib/proceso";
import { dirDatos, FFMPEG } from "@/lib/rutas";
import { NEGATIVO_REALISTA } from "@/lib/setup-video";
import { VIDEO_LIBRE } from "@/lib/video-libre";
import { generarImagenesLote, instalacionWan2gp } from "@/lib/wan2gp";
import { filmarToma, guardarAccion, hacer, RESOLUCION_ACCION } from "./accion";
import { RESOLUCION_CUADRO } from "./actuar";
import { leerMedio, rutaArchivo } from "./artcraft-motor/medios";
import type { ContextoPlano } from "./plano";
import { slugDe } from "./servicios";

/** Cómo empieza cada toma y qué se mueve en ella. El producto casi no se mueve: así no se deforma. */
const TOMAS = [
  { foto: "Wide hero shot, the product standing in the center with space around it", mueve: "The camera glides slowly forward toward the product while light and small background details move softly" },
  { foto: "Close-up from a low three-quarter angle that shows its material and details", mueve: "The camera slides slowly sideways past the product and a soft reflection travels over its surface" },
  { foto: "Medium shot from slightly above, the product ready to be used, with one or two props around it", mueve: "The camera orbits gently around the product and settles, with the light warming up slightly" },
] as const;

const limpio = (s: string) => s.replace(/["“”«»]/g, "").replace(/[.\s]+$/, "");

export function promptFotoProducto(i: number, p: Extract<PedidoFotoVideo, { modo: "producto" }>): string {
  return [
    `Show the same product from the picture${p.fotos.length > 1 ? "s (they are different views of one single product)" : ""}${p.texto ? ` (${limpio(p.texto)})` : ""}, keeping exactly the same shape, proportions, colors, materials, label and logo`,
    TOMAS[i]!.foto,
    `Place: ${LUGARES_FOTO[p.lugar]}`,
    "Real product photograph, sharp product, natural shadows, no people, no added text, no watermark",
  ].join(". ");
}

const TOMA_REAL = "One single continuous shot with no cuts, smooth camera movement at natural real-time speed, real footage";
export const promptMueveProducto = (i: number) => `${TOMAS[i]!.mueve}. The product stays rigid and keeps its exact shape, label and colors. ${TOMA_REAL}`;
export const promptTransicion = (texto: string) =>
  `${texto ? limpio(texto) : "The scene changes smoothly and naturally from the first picture into the last one"}. One single continuous shot with no cuts, fluid motion at natural real-time speed`;

const entrada = (dir: string, n: number) => path.join(dir, `entrada-${n}.png`);

/** Crea el proyecto con copia de las fotos (después se pueden borrar) y lo pone en la fila. */
export async function pedirFotoVideo(pedido: PedidoFotoVideo) {
  const medios = await Promise.all(pedido.fotos.map(leerMedio));
  for (const m of medios) if (!m || m.clase !== "image" || m.quitado) throw new Error("Una de las fotos ya no está: elige otra.");
  const nombre = (pedido.texto || (pedido.modo === "producto" ? "Mi producto en video" : "De una foto a otra")).slice(0, 120);
  const slug = slugDe(nombre);
  await crearCarpetas(slug);
  const dir = path.join(dirDatos(), slug, "build", "foto-video");
  await fs.mkdir(dir, { recursive: true });
  for (const [i, m] of medios.entries()) await correr(FFMPEG, ["-v", "error", "-y", "-i", rutaArchivo(m!), "-frames:v", "1", entrada(dir, i + 1)]);
  const p = await db.proyecto.create({ data: { slug, nombre, tema: nombre, formato: pedido.formato, plantilla: VIDEO_LIBRE, estado: "generando" } });
  await encolar(p.id, "foto.video", { pedido, cadena: pedido.animo ? ["musica.generar", "render.entregar"] : [] });
  return p;
}

/** La foto con la forma del video, llenándolo: las dos de una transición tienen que medir lo mismo. */
async function aLaForma(foto: string, salida: string, formato: Formato) {
  const [w, h] = RESOLUCION_ACCION[formato].split("x");
  await correr(FFMPEG, ["-v", "error", "-y", "-i", foto, "-vf", `scale=${w}:${h}:force_original_aspect_ratio=increase:flags=lanczos,crop=${w}:${h},setsar=1`, "-frames:v", "1", salida]);
}

type AlEmpezar = (etapa: string, avance: number, hasta?: number) => Promise<void>;

async function fotosDeProducto(ctx: ContextoPlano, dir: string, pedido: Extract<PedidoFotoVideo, { modo: "producto" }>): Promise<string[]> {
  const foto = (i: number) => path.join(dir, `foto-${i + 1}.png`);
  const hechas = await fs.readdir(dir);
  const faltan = [...TOMAS.keys()].filter((i) => !hechas.includes(path.basename(foto(i))));
  if (faltan.length) {
    const semilla = randomInt(1_000_000_000);
    const referencias = pedido.fotos.map((_, i) => entrada(dir, i + 1));
    const rutas = await generarImagenesLote({
      ...ctx, instalacion: instalacionWan2gp(), dirCorrida: path.join(dir, "fotos", String(semilla)),
      ajustes: faltan.map((i) => ({ ...ajustesEdicion(promptFotoProducto(i, pedido), referencias, semilla + i), resolution: RESOLUCION_CUADRO[pedido.formato] })),
    });
    for (const [n, i] of faltan.entries()) {
      const ruta = rutas[n];
      if (ruta) await hacer(foto(i), (parcial) => correr(FFMPEG, ["-v", "error", "-y", "-i", ruta, "-frames:v", "1", parcial]));
    }
    if (rutas.some((r) => !r)) throw new Error("No salió una de las fotos. Pulsa «Volver a intentar»: sólo se hace lo que falta.");
  }
  return [...TOMAS.keys()].map(foto);
}

/** El trabajo «foto.video» completo (usa la GPU). */
export async function crearFotoVideo(ctx: ContextoPlano, proyectoId: string, pedido: PedidoFotoVideo, alEmpezar: AlEmpezar) {
  const dir = path.join(ctx.dir, "build", "foto-video");
  const comun = { dir, formato: pedido.formato, segundos: 5, modelos: ["i2v"], negativo: `${NEGATIVO_REALISTA}, scene cut, jump cut, camera shake` };
  const i2v = { ...LIGHTNING_ACCION, resolution: RESOLUCION_ACCION[pedido.formato] };
  const tomas: Parameters<typeof guardarAccion>[3] = [];
  if (pedido.modo === "producto") {
    await alEmpezar("Haciendo las fotos de tu producto", 0.02, 0.2);
    const fotos = await fotosDeProducto(ctx, dir, pedido);
    for (const [i, imagen] of fotos.entries()) {
      await alEmpezar(`Animando la toma ${i + 1} de ${fotos.length}`, 0.2 + (0.75 * i) / fotos.length, 0.2 + (0.75 * (i + 1)) / fotos.length);
      const prompt = promptMueveProducto(i);
      tomas.push({ prompt, licencia: `imagen de inicio: ${LICENCIA_RETOQUE}`, ruta: await filmarToma(ctx, { ...comun, n: i + 1, prompt, imagen, i2v }) });
    }
  } else {
    const [inicio, fin] = [path.join(dir, "inicio.png"), path.join(dir, "fin.png")];
    await hacer(inicio, (parcial) => aLaForma(entrada(dir, 1), parcial, pedido.formato));
    await hacer(fin, (parcial) => aLaForma(entrada(dir, 2), parcial, pedido.formato));
    await alEmpezar("Creando lo que pasa entre tus fotos", 0.05, 0.95);
    const prompt = promptTransicion(pedido.texto);
    // Sin la «E», Wan2GP no mira la foto del final.
    tomas.push({ prompt, ruta: await filmarToma(ctx, { ...comun, n: 1, prompt, imagen: inicio, i2v: { ...i2v, image_prompt_type: "SE", image_end: fin } }) });
  }
  await alEmpezar("Guardando el video", 0.95);
  return guardarAccion(ctx, proyectoId, pedido, tomas, pedido.modo === "producto" ? "Tu producto en video" : "De una foto a otra");
}
