/**
 * «Tu foto en video» (/foto-a-video), cuatro caminos con las piezas de «One-shot» y «Video de modelo»:
 * - producto: de la foto salen tres tomas en un lugar bonito (Qwen Edit) y cada una se anima (Wan 2.2 I2V 14B).
 * - persona: alguien inventado muestra el producto en tres tomas; la primera foto crea a esa persona y las otras la repiten.
 * - giro: Qwen imagina los otros tres lados de la foto y Wan une cada par, hasta volver al principio.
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
import { LUGARES_FOTO, QUIEN_MUESTRA, TOMAS_FOTO, type ModoFotoVideo, type PedidoFotoVideo } from "@/lib/foto-video";
import { LIGHTNING_ACCION } from "@/lib/lightning";
import { correr } from "@/lib/proceso";
import { dirDatos, FFMPEG } from "@/lib/rutas";
import { NEGATIVO_REALISTA } from "@/lib/setup-video";
import { VIDEO_LIBRE } from "@/lib/video-libre";
import { generarImagenesLote, instalacionWan2gp } from "@/lib/wan2gp";
import { filmarToma, guardarAccion, hacer, RESOLUCION_ACCION } from "./accion";
import { RESOLUCION_CUADRO } from "./actuar";
import { instruccionDeAngulo } from "./artcraft-motor/catalogo";
import { leerMedio, rutaArchivo } from "./artcraft-motor/medios";
import { copiarElementos, rutaElemento } from "./elementos";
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

/** Los otros lados, en el orden en que pasa la cámara; después del último vuelve a la foto. */
const LADOS = [90, 180, -90] as const;
export const promptLado = (i: number) => `${instruccionDeAngulo({ horizontal: LADOS[i]! })} Same distance to the subject, same height, subject centered, no added text`;

const MUESTRA = [
  { foto: "waist-up shot at home in natural window light, holding the product up next to the face and smiling at the camera", mueve: "The person smiles, tilts the product slightly toward the camera and nods" },
  { foto: "close-up of the hands of the person holding the product, the face softly out of focus behind", mueve: "The hands turn the product slowly to show its front while the camera moves in a little" },
  { foto: "medium shot at a table, the product standing in front and the person pointing at it with an open hand", mueve: "The person points at the product with an open hand, looks at it and then smiles at the camera" },
] as const;

/** `conPersona`: la primera imagen de referencia es la persona (elegida, o la de la primera foto). */
export function promptFotoPersona(i: number, p: Extract<PedidoFotoVideo, { modo: "persona" }>, conPersona: boolean): string {
  return [
    `Create one single new photo, not a collage: ${MUESTRA[i]!.foto}`,
    conPersona ? "Picture 1 shows the person: keep the same face, hairstyle, age and clothes" : `The person is ${QUIEN_MUESTRA[p.quien]}, wearing everyday clothes`,
    `The product is the one from ${conPersona ? "the other picture" : "the picture"}${p.fotos.length > 1 ? "s" : ""}${p.texto ? ` (${limpio(p.texto)})` : ""}: keep exactly its shape, proportions, colors, materials, label and logo, at its real size`,
    "Casual smartphone-style photo, natural hands with five fingers, product in focus, no added text, no watermark",
  ].join(". ");
}

const TOMA_REAL = "One single continuous shot with no cuts, smooth camera movement at natural real-time speed, real footage";
export const promptMueveProducto = (i: number) => `${TOMAS[i]!.mueve}. The product stays rigid and keeps its exact shape, label and colors. ${TOMA_REAL}`;
export const promptMuestra = (i: number) => `${MUESTRA[i]!.mueve}. The product stays rigid and keeps its exact shape, label and colors, and the face stays the same. ${TOMA_REAL}`;
const PROMPT_GIRO = `The camera orbits around the subject at a constant speed, always to the same side and at the same distance. The subject stays completely still. ${TOMA_REAL}`;
export const promptTransicion = (texto: string) =>
  `${texto ? limpio(texto) : "The scene changes smoothly and naturally from the first picture into the last one"}. One single continuous shot with no cuts, fluid motion at natural real-time speed`;

const NOMBRES: Record<ModoFotoVideo, string> = { producto: "Mi producto en video", persona: "Alguien muestra mi producto", giro: "La cámara gira alrededor", transicion: "De una foto a otra" };
const NOTAS: Record<ModoFotoVideo, string> = { producto: "Tu producto en video", persona: "Alguien muestra tu producto (persona creada con IA)", giro: "La cámara gira alrededor", transicion: "De una foto a otra" };

const entrada = (dir: string, n: number) => path.join(dir, `entrada-${n}.png`);

/** Crea el proyecto con copia de las fotos (después se pueden borrar) y lo pone en la fila. */
export async function pedirFotoVideo(pedido: PedidoFotoVideo) {
  const medios = await Promise.all(pedido.fotos.map(leerMedio));
  for (const m of medios) if (!m || m.clase !== "image" || m.quitado) throw new Error("Una de las fotos ya no está: elige otra.");
  const nombre = (pedido.texto || NOMBRES[pedido.modo]).slice(0, 120);
  const slug = slugDe(nombre);
  await crearCarpetas(slug);
  const dir = path.join(dirDatos(), slug, "build", "foto-video");
  await fs.mkdir(dir, { recursive: true });
  for (const [i, m] of medios.entries()) await correr(FFMPEG, ["-v", "error", "-y", "-i", rutaArchivo(m!), "-frames:v", "1", entrada(dir, i + 1)]);
  if (pedido.modo === "persona" && pedido.presentador) await copiarElementos([pedido.presentador], dir, { sinReales: true, tope: 1 });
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

/** Las fotos nuevas que hacen falta, `foto-<n>.png`: las que ya están no se repiten. */
async function hacerFotos(ctx: ContextoPlano, dir: string, formato: Formato, fotos: { n: number; prompt: string; referencias: string[] }[]): Promise<string[]> {
  const foto = (n: number) => path.join(dir, `foto-${n}.png`);
  const hechas = await fs.readdir(dir);
  const faltan = fotos.filter((f) => !hechas.includes(path.basename(foto(f.n))));
  if (faltan.length) {
    const semilla = randomInt(1_000_000_000);
    const rutas = await generarImagenesLote({
      ...ctx, instalacion: instalacionWan2gp(), dirCorrida: path.join(dir, "fotos", String(semilla)),
      ajustes: faltan.map((f) => ({ ...ajustesEdicion(f.prompt, f.referencias, semilla + f.n), resolution: RESOLUCION_CUADRO[formato] })),
    });
    for (const [i, f] of faltan.entries()) {
      const ruta = rutas[i];
      if (ruta) await hacer(foto(f.n), (parcial) => correr(FFMPEG, ["-v", "error", "-y", "-i", ruta, "-frames:v", "1", parcial]));
    }
    if (rutas.some((r) => !r)) throw new Error("No salió una de las fotos. Pulsa «Volver a intentar»: sólo se hace lo que falta.");
  }
  return fotos.map((f) => foto(f.n));
}

interface Toma { prompt: string; imagen: string; /** El último cuadro, si tiene que llegar a una foto. */ fin?: string }

/** Las fotos de inicio (y de llegada) de cada toma. Usa la GPU en todos los modos menos en la transición. */
async function prepararTomas(ctx: ContextoPlano, dir: string, pedido: PedidoFotoVideo, alEmpezar: AlEmpezar): Promise<Toma[]> {
  const entradas = pedido.fotos.map((_, i) => entrada(dir, i + 1));
  const conForma = async (foto: string, nombre: string) => {
    const salida = path.join(dir, `${nombre}.png`);
    await hacer(salida, (parcial) => aLaForma(foto, parcial, pedido.formato));
    return salida;
  };
  if (pedido.modo === "transicion") return [{ prompt: promptTransicion(pedido.texto), imagen: await conForma(entradas[0]!, "inicio"), fin: await conForma(entradas[1]!, "fin") }];
  if (pedido.modo === "producto") {
    await alEmpezar("Haciendo las fotos de tu producto", 0.02, 0.2);
    const fotos = await hacerFotos(ctx, dir, pedido.formato, TOMAS.map((_, i) => ({ n: i + 1, prompt: promptFotoProducto(i, pedido), referencias: entradas })));
    return fotos.map((imagen, i) => ({ prompt: promptMueveProducto(i), imagen }));
  }
  if (pedido.modo === "persona") {
    await alEmpezar("Creando a la persona con tu producto", 0.02, 0.1);
    const elegida = pedido.presentador ? [rutaElemento(dir, 0)] : [];
    const [primera] = await hacerFotos(ctx, dir, pedido.formato, [{ n: 1, prompt: promptFotoPersona(0, pedido, elegida.length > 0), referencias: [...elegida, ...entradas] }]);
    await alEmpezar("Haciendo las otras fotos", 0.1, 0.2);
    // La primera foto manda la cara y la ropa de las demás.
    const otras = await hacerFotos(ctx, dir, pedido.formato, [1, 2].map((i) => ({ n: i + 1, prompt: promptFotoPersona(i, pedido, true), referencias: [primera!, ...entradas] })));
    return [primera!, ...otras].map((imagen, i) => ({ prompt: promptMuestra(i), imagen }));
  }
  await alEmpezar("Imaginando los otros lados", 0.02, 0.2);
  const frente = await conForma(entradas[0]!, "frente");
  const lados = await hacerFotos(ctx, dir, pedido.formato, LADOS.map((_, i) => ({ n: i + 1, prompt: promptLado(i), referencias: [frente] })));
  const vuelta = [frente];
  for (const [i, lado] of lados.entries()) vuelta.push(await conForma(lado, `lado-${i + 1}`));
  const prompt = `${pedido.texto ? `${limpio(pedido.texto)}. ` : ""}${PROMPT_GIRO}`;
  return vuelta.map((imagen, i) => ({ prompt, imagen, fin: vuelta[(i + 1) % vuelta.length]! }));
}

/** El trabajo «foto.video» completo (usa la GPU). */
export async function crearFotoVideo(ctx: ContextoPlano, proyectoId: string, pedido: PedidoFotoVideo, alEmpezar: AlEmpezar) {
  const dir = path.join(ctx.dir, "build", "foto-video");
  const comun = { dir, formato: pedido.formato, segundos: TOMAS_FOTO[pedido.modo].segundos, modelos: ["i2v"], negativo: `${NEGATIVO_REALISTA}, scene cut, jump cut, camera shake` };
  const i2v = { ...LIGHTNING_ACCION, resolution: RESOLUCION_ACCION[pedido.formato] };
  const preparadas = await prepararTomas(ctx, dir, pedido, alEmpezar);
  const desde = pedido.modo === "transicion" ? 0.05 : 0.2;
  const tomas: Parameters<typeof guardarAccion>[3] = [];
  for (const [i, { prompt, imagen, fin }] of preparadas.entries()) {
    const parte = (0.95 - desde) / preparadas.length;
    await alEmpezar(preparadas.length > 1 ? `Animando la toma ${i + 1} de ${preparadas.length}` : "Creando lo que pasa entre tus fotos", desde + parte * i, desde + parte * (i + 1));
    // Sin la «E», Wan2GP no mira la foto del final.
    const ruta = await filmarToma(ctx, { ...comun, n: i + 1, prompt, imagen, i2v: fin ? { ...i2v, image_prompt_type: "SE", image_end: fin } : i2v });
    tomas.push({ prompt, ruta, ...(pedido.modo !== "transicion" && { licencia: `imagen de inicio: ${LICENCIA_RETOQUE}` }) });
  }
  await alEmpezar("Guardando el video", 0.95);
  return guardarAccion(ctx, proyectoId, pedido, tomas, NOTAS[pedido.modo]);
}
