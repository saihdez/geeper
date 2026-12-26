/**
 * «Video de modelo» (/video-modelo): con un clic, una modelo o un modelo creado con IA posa en un video corto.
 *
 * Un solo trabajo (`modelo.crear`) hace el avatar, sus fotos en poses, elige las mejores y las anima. Después la
 * cadena de la cola pone la música (`musica.generar`) y arma el video final (`render.entregar`). Todo queda en
 * `build/modelo/`: al volver a intentar, lo ya hecho no se repite.
 *
 * Los temas son una lista cerrada, sin texto libre: la persona siempre es adulta, inventada y va vestida.
 */
import { randomInt } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { crearCarpetas, describirAsset } from "@/lib/almacen";
import { ajustesEdicion, crearPropuesta, ESTILOS, EstiloZ, generarPropuesta, guardarAvatar, LICENCIA_RETOQUE, Pedido, rutaRetrato, type Estilo } from "@/lib/avatares";
import { detectarCaras } from "@/lib/caras";
import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import { Formato } from "@/lib/esquema";
import { correr } from "@/lib/proceso";
import { dirDatos, FFMPEG } from "@/lib/rutas";
import { PROMPT_DESENFOQUE } from "@/lib/setup-video";
import { VIDEO_LIBRE } from "@/lib/video-libre";
import { cabeEnRam, generarImagenesLote, instalacionWan2gp, MODELOS_PLANO } from "@/lib/wan2gp";
import { filmarToma, guardarAccion, hacer } from "./accion";
import { RESOLUCION_CUADRO } from "./actuar";
import type { ContextoPlano } from "./plano";
import { slugDe } from "./servicios";

export const GENEROS = ["mujer", "hombre"] as const;
type Genero = (typeof GENEROS)[number];

/** Ropa y lugar de cada tema, en inglés para el modelo; el nombre es el del video en «Mis videos». */
const TEMAS = {
  sexy: {
    nombre: "Sexy y moda",
    ropa: { mujer: "a fitted black satin evening dress with a side slit and high heels", hombre: "an open-collar black silk shirt, tailored trousers and leather shoes" },
    lugar: "a stylish loft with warm evening light", aire: "confident, alluring high-fashion editorial mood",
  },
  elegante: {
    nombre: "Elegante",
    ropa: { mujer: "a long emerald evening gown with fine jewelry", hombre: "a tailored navy three-piece suit" },
    lugar: "a grand hotel lobby with marble floors", aire: "refined luxury fashion editorial mood",
  },
  urbana: {
    nombre: "Moda urbana",
    ropa: { mujer: "an oversized denim jacket, white top, cargo pants and sneakers", hombre: "a bomber jacket, white t-shirt, cargo pants and sneakers" },
    lugar: "a modern city street in the late afternoon", aire: "relaxed streetwear campaign mood",
  },
  deportiva: {
    nombre: "Deportiva",
    ropa: { mujer: "a matching sports top and leggings with a light training jacket and running shoes", hombre: "a fitted training t-shirt, joggers and running shoes" },
    lugar: "a bright modern gym", aire: "energetic sportswear campaign mood",
  },
  verano: {
    nombre: "Verano",
    ropa: { mujer: "a flowing floral summer dress and sandals", hombre: "an open linen shirt over a white tank top, linen trousers and sandals" },
    lugar: "a sunny seaside terrace", aire: "fresh summer fashion campaign mood",
  },
} as const;
export type Tema = keyof typeof TEMAS;
export const IDS_TEMAS = Object.keys(TEMAS) as [Tema, ...Tema[]];

/** En el orden en que pasarían de verdad. En todas se ve la cara: así se puede elegir y la persona es la misma. */
const POSES = [
  { foto: "standing tall facing the camera, one hand on the hip", mueve: "shifts their weight from one leg to the other, tilts the head and smiles slightly" },
  { foto: "walking toward the camera, mid-step, arms relaxed", mueve: "keeps walking toward the camera with steady, natural steps, arms swinging gently" },
  { foto: "walking at a three-quarter angle, looking at the camera", mueve: "walks a few steps forward and turns the gaze to the camera" },
  { foto: "body turned away, looking back over the shoulder at the camera", mueve: "slowly turns the whole body around to face the camera" },
  { foto: "standing, adjusting the clothes with one hand, looking at the camera", mueve: "adjusts the outfit, runs a hand through the hair and looks up at the camera" },
  { foto: "leaning one shoulder against a wall, arms relaxed", mueve: "pushes gently off the wall and straightens up while looking at the camera" },
  { foto: "standing next to a chair, one hand on its back", mueve: "walks around the chair and sits down on it with a smooth, natural movement" },
  { foto: "sitting on a chair, legs crossed, back straight, looking at the camera", mueve: "uncrosses the legs, leans forward a little and holds the gaze" },
  { foto: "sitting on the edge of a chair, hands on the knees", mueve: "stands up from the chair in one smooth movement and faces the camera" },
  { foto: "standing close to the camera, framed from the waist up, soft smile", mueve: "breathes, blinks, turns the face slowly to the camera and smiles" },
] as const;

/** Fotos que se animan. */
export const ELEGIDAS = 4;
export const CANTIDADES = [4, 6, 8, 10] as const;
const SEGUNDOS = 5;
const ANIMO = "upbeat";

/** Con qué se puede animar en este equipo. */
export const modelosVideoModelo = () => MODELOS_PLANO.filter((m) => !m.nube && cabeEnRam(m));

export const PedidoModelo = z.object({
  genero: z.enum(GENEROS).default("mujer"),
  tema: z.enum(IDS_TEMAS).default("sexy"),
  estilo: EstiloZ.default("hiperreal"),
  imagenes: z.number().int().min(ELEGIDAS).max(POSES.length).default(6),
  formato: Formato.default("9:16"),
  modelo: z.string().refine((id) => modelosVideoModelo().some((m) => m.id === id), "Ese modelo de animación no está disponible en este equipo.").default("i2v"),
});
export type PedidoModelo = z.infer<typeof PedidoModelo>;

/** `cantidad` poses repartidas de la primera a la última, sin perder el orden (función pura). */
export const posesPara = (cantidad: number) => Array.from({ length: cantidad }, (_, i) => POSES[Math.round((i * (POSES.length - 1)) / (cantidad - 1))]!);

const quien = (g: Genero) => (g === "mujer" ? "adult woman, 28 years old, professional fashion model" : "adult man, 30 years old, professional fashion model");

export function descripcionModelo(p: Pick<PedidoModelo, "genero" | "tema">): string {
  const t = TEMAS[p.tema];
  return `${quien(p.genero)}, wearing ${t.ropa[p.genero]}, ${t.aire}`;
}

export function promptFoto(p: PedidoModelo, pose: string): string {
  const t = TEMAS[p.tema];
  return [
    `Show the same ${quien(p.genero)} from the picture, keeping exactly the same face, hairstyle, identity, age and art style`,
    `New pose: ${pose}`,
    `Fully dressed in ${t.ropa[p.genero]}, the same outfit in every picture`,
    `Place: ${t.lugar}, ${t.aire}`,
    "Full body in frame unless the pose says otherwise, face clearly visible, natural anatomy and hands, one single person, no text, no watermark",
  ].join(". ");
}

const DE_FOTO: readonly Estilo[] = ["realista", "natural", "hiperreal", "blanco-negro"];

export function promptMovimiento(p: PedidoModelo, mueve: string): string {
  return [
    `The ${p.genero === "mujer" ? "woman" : "man"} ${mueve}`,
    "One single continuous shot with no cuts, realistic human body movement with real weight and balance, clothes and hair follow the motion, steady camera",
    DE_FOTO.includes(p.estilo) ? `${PROMPT_DESENFOQUE}, real footage` : "keep the same art style",
  ].join(". ");
}

/** Los números (desde 1) de las `cuantas` con mejor nota, en su orden original; en un empate gana la primera (función pura). */
export function elegirMejores(notas: number[], cuantas: number): number[] {
  return notas.map((nota, i) => ({ nota, n: i + 1 })).sort((a, b) => b.nota - a.nota || a.n - b.n).slice(0, cuantas).map((x) => x.n).sort((a, b) => a - b);
}

/** Crea el proyecto y lo pone en la fila; la música y el video final siguen solos. */
export async function pedirVideoModelo(pedido: PedidoModelo) {
  const nombre = `Video de modelo: ${TEMAS[pedido.tema].nombre}`;
  const slug = slugDe(nombre);
  await crearCarpetas(slug);
  const p = await db.proyecto.create({ data: { slug, nombre, tema: nombre, formato: pedido.formato, plantilla: VIDEO_LIBRE, estado: "generando" } });
  await encolar(p.id, "modelo.crear", { pedido, cadena: ["musica.generar", "render.entregar"] });
  return p;
}

/** Qué tan clara se ve la cara en cada foto (YuNet, sin la tarjeta): una cara deforme o tapada saca menos. */
async function notasDeCara(ctx: ContextoPlano, dir: string, archivos: string[]): Promise<number[]> {
  try {
    const assets = await Promise.all(archivos.map((a) => describirAsset(dir, a, { id: a, tipo: "imagen", source: "archivo", licencia: LICENCIA_RETOQUE })));
    const caras = await detectarCaras({ ...ctx, dir }, assets, ctx.signal);
    return archivos.map((a) => caras[a]?.confianza ?? 0);
  } catch (e) {
    if (ctx.signal?.aborted) throw e;
    ctx.log(`No se pudieron comparar las caras (${e instanceof Error ? e.message.split("\n")[0] : e}): se usan las primeras fotos.`);
    return archivos.map(() => 0);
  }
}

/** El trabajo «modelo.crear» completo (usa la GPU). */
export async function crearVideoModelo(ctx: ContextoPlano, proyectoId: string, pedido: PedidoModelo, alEmpezar: (etapa: string, avance: number) => Promise<void>) {
  const dir = path.join(ctx.dir, "build", "modelo");
  await fs.mkdir(dir, { recursive: true });

  const retrato = path.join(dir, "retrato.png");
  await alEmpezar("Creando a tu modelo", 0.02);
  await hacer(retrato, async (parcial) => {
    const propuesta = await crearPropuesta({ pedido: Pedido.parse({ descripcion: descripcionModelo(pedido), estilo: pedido.estilo }) });
    const { tomas } = await generarPropuesta(ctx, propuesta);
    if (!tomas.length) throw new Error("No salió ningún retrato. Pulsa «Volver a intentar».");
    const [mejor] = elegirMejores(await notasDeCara(ctx, dirDatos(), tomas), 1);
    const numero = Number(path.basename(tomas[mejor! - 1]!).match(/\d+/)![0]);
    const avatar = await guardarAvatar(propuesta, numero, `Modelo ${TEMAS[pedido.tema].nombre}`);
    await fs.copyFile(rutaRetrato(avatar.id), parcial);
  });

  const poses = posesPara(pedido.imagenes);
  const foto = (n: number) => path.join(dir, `foto-${n}.png`);
  const hechas = await fs.readdir(dir);
  const faltan = poses.map((pose, i) => ({ pose, n: i + 1 })).filter(({ n }) => !hechas.includes(`foto-${n}.png`));
  if (faltan.length) {
    await alEmpezar("Haciendo sus fotos", 0.12);
    const semilla = randomInt(1_000_000_000);
    const rutas = await generarImagenesLote({
      ...ctx, instalacion: instalacionWan2gp(), dirCorrida: path.join(dir, "wan2gp", new Date().toISOString().replace(/[:.]/g, "-")),
      ajustes: faltan.map(({ pose, n }) => ({ ...ajustesEdicion(promptFoto(pedido, pose.foto), [retrato], semilla + n), resolution: RESOLUCION_CUADRO[pedido.formato] })),
    });
    for (const [i, { n }] of faltan.entries()) {
      const ruta = rutas[i];
      if (ruta) await hacer(foto(n), (parcial) => correr(FFMPEG, ["-v", "error", "-y", "-i", ruta, "-frames:v", "1", parcial]));
    }
    const sinHacer = rutas.filter((r) => !r).length;
    if (sinHacer) throw new Error(`Faltaron ${sinHacer} de ${poses.length} fotos. Pulsa «Volver a intentar»: sólo se hacen las que faltan.`);
  }

  await alEmpezar("Eligiendo las mejores fotos", 0.3);
  const elegidas = elegirMejores(await notasDeCara(ctx, dir, poses.map((_, i) => `foto-${i + 1}.png`)), ELEGIDAS);
  ctx.log(`Fotos elegidas: ${elegidas.join(", ")} de ${poses.length}`);

  const tomas: { ruta: string; prompt: string }[] = [];
  for (const [i, n] of elegidas.entries()) {
    await alEmpezar(`Animando la foto ${i + 1} de ${elegidas.length}`, 0.32 + (0.6 * i) / elegidas.length);
    const prompt = promptMovimiento(pedido, poses[n - 1]!.mueve);
    tomas.push({ prompt, ruta: await filmarToma(ctx, { dir, n, prompt, formato: pedido.formato, imagen: foto(n), segundos: SEGUNDOS, modelos: [...new Set([pedido.modelo, "rapido"])] }) });
  }

  await alEmpezar("Uniendo las tomas", 0.95);
  return guardarAccion(ctx, proyectoId, pedido, tomas, "Video de modelo");
}

/** Lo que recibe «musica.generar» al seguir en la cadena. */
export const MUSICA_MODELO = { pedido: { animo: ANIMO } };

/** Lo que se puede elegir en la pantalla, con lo recomendado ya puesto. */
export const opcionesVideoModelo = () => ({
  porDefecto: PedidoModelo.parse({}),
  elegidas: ELEGIDAS,
  generos: GENEROS,
  temas: IDS_TEMAS,
  cantidades: CANTIDADES,
  estilos: Object.entries(ESTILOS).map(([id, e]) => ({ id: id as Estilo, nombre: e.nombre as string })),
  modelos: modelosVideoModelo().map((m) => ({ id: m.id, nombre: m.nombre, descripcion: m.descripcion, minutos: m.minutos })),
});
export type OpcionesVideoModelo = ReturnType<typeof opcionesVideoModelo>;
