/**
 * «Video de modelo» (/video-modelo): con un clic, una modelo o un modelo creado con IA posa en un video corto.
 *
 * Un solo trabajo (`modelo.crear`) hace el avatar, sus fotos en poses, elige las mejores y las anima. Después la
 * cadena de la cola pone la música (`musica.generar`) y arma el video final (`render.entregar`). Todo queda en
 * `build/modelo/`: al volver a intentar, lo ya hecho no se repite.
 *
 * Antes se puede decir cómo es la persona y elegirla entre varios retratos (`pedirOpciones`, con las propuestas de
 * «Avatares»). Temas y rasgos son listas cerradas, sin texto libre: siempre es adulta, inventada y va vestida.
 * Quien salió de aquí queda en «Avatares» y puede volver a posar (`personaDe`).
 */
import { randomInt } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { crearCarpetas, describirAsset } from "@/lib/almacen";
import { ajustesEdicion, crearPropuesta, ESTILOS, EstiloZ, generarPropuesta, guardarAvatar, leerAvatar, leerPropuesta, LICENCIA_RETOQUE, listarAvatares, Pedido, rutaRetrato, type Avatar, type Estilo } from "@/lib/avatares";
import { detectarCaras } from "@/lib/caras";
import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import { Formato } from "@/lib/esquema";
import { revisarWan2gp } from "@/lib/instalar-wan2gp";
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

/** Cómo es la persona, en inglés para el modelo. Lo que no se elige lo decide el modelo. */
export const RASGOS = {
  edad: { veintes: "25 years old", treintas: "35 years old", cuarentas: "45 years old", sesentas: "62 years old" },
  origen: { latino: "Latin American features", europeo: "European features", africano: "African features", asiatico: "East Asian features", indio: "South Asian features", arabe: "Middle Eastern features" },
  piel: { clara: "fair skin", triguena: "olive skin", morena: "brown skin", oscura: "deep dark skin" },
  colorPelo: { negro: "black hair", castano: "brown hair", rubio: "blonde hair", pelirrojo: "red hair", canoso: "gray hair" },
  peinado: { corto: "short hairstyle", medio: "shoulder-length hairstyle", largo: "long straight hairstyle", ondulado: "long wavy hairstyle", rizado: "curly hairstyle", recogido: "hair tied back" },
  ojos: { marrones: "brown eyes", verdes: "green eyes", azules: "blue eyes", miel: "hazel eyes" },
  cuerpo: { delgado: "slim healthy build", atletico: "athletic build", curvas: "curvy build", grande: "plus-size build" },
} as const;
type Rasgo = keyof typeof RASGOS;
const IDS_RASGOS = Object.keys(RASGOS) as Rasgo[];
const unRasgo = <R extends Rasgo>(r: R) => z.enum(Object.keys(RASGOS[r]) as [keyof (typeof RASGOS)[R] & string]).optional();
const Rasgos = z.object({
  edad: unRasgo("edad"), origen: unRasgo("origen"), piel: unRasgo("piel"), colorPelo: unRasgo("colorPelo"),
  peinado: unRasgo("peinado"), ojos: unRasgo("ojos"), cuerpo: unRasgo("cuerpo"),
});
type Rasgos = z.infer<typeof Rasgos>;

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
  rasgos: Rasgos.default({}),
  /** El retrato que eligió la persona; sin él, el trabajo hace los suyos y se queda con el de cara más clara. */
  elegida: z.object({ propuesta: z.string().regex(/^[a-z0-9]+$/), toma: z.number().int().min(1).max(40) }).optional(),
  /** Alguien de «Avatares» que ya posó: manda sobre `elegida`, y su género, sus rasgos y su estilo sobre los del pedido. */
  avatar: z.string().regex(/^[a-z0-9-]+$/).optional(),
});
export type PedidoModelo = z.infer<typeof PedidoModelo>;

/** `cantidad` poses repartidas de la primera a la última, sin perder el orden (función pura). */
export const posesPara = (cantidad: number) => Array.from({ length: cantidad }, (_, i) => POSES[Math.round((i * (POSES.length - 1)) / (cantidad - 1))]!);

function quien({ genero, rasgos }: { genero: Genero; rasgos: Rasgos }): string {
  const edad = rasgos.edad ? RASGOS.edad[rasgos.edad] : genero === "mujer" ? "28 years old" : "30 years old";
  const otros = IDS_RASGOS.filter((r) => r !== "edad" && rasgos[r]).map((r) => (RASGOS[r] as Record<string, string>)[rasgos[r]!]!);
  return [genero === "mujer" ? "adult woman" : "adult man", edad, ...otros, "professional fashion model"].join(", ");
}

export function descripcionModelo(p: Pick<PedidoModelo, "genero" | "tema" | "rasgos">): string {
  const t = TEMAS[p.tema];
  return `${quien(p)}, wearing ${t.ropa[p.genero]}, ${t.aire}`;
}

/**
 * Cómo es un avatar que puede posar, o null (función pura). Sólo vale quien nació de las listas cerradas de aquí y no
 * tiene retoques con texto libre: de los demás no se sabe si es una persona adulta e inventada.
 */
export function personaDe(a: Pick<Avatar, "origen" | "modelo" | "descripcion" | "estilo" | "versiones">): Pick<PedidoModelo, "genero" | "rasgos" | "estilo"> | null {
  if (a.origen !== "descripcion" || a.modelo || a.versiones.some((v) => !/^Ampliar ×[\d.]+$/.test(v.nota))) return null;
  const partes = a.descripcion.split(", ");
  const genero: Genero = partes[0] === "adult man" ? "hombre" : "mujer";
  const rasgos = Rasgos.parse(Object.fromEntries(IDS_RASGOS.map((r) => [r, Object.entries(RASGOS[r]).find(([, texto]) => partes.includes(texto))?.[0]])));
  return IDS_TEMAS.some((tema) => descripcionModelo({ genero, tema, rasgos }) === a.descripcion) ? { genero, rasgos, estilo: a.estilo } : null;
}

export function promptFoto(p: PedidoModelo, pose: string): string {
  const t = TEMAS[p.tema];
  return [
    `Show the same ${quien(p)} from the picture, keeping exactly the same face, hairstyle, identity, age and art style`,
    `New pose: ${pose}`,
    `Fully dressed in ${t.ropa[p.genero]}, the same outfit in every picture`,
    `Place: ${t.lugar}, ${t.aire}`,
    "Full body in frame unless the pose says otherwise, face clearly visible, natural anatomy and hands, one single person, no text, no watermark",
  ].join(". ");
}

/** Los estilos que parecen una foto; en los demás no se pide realismo. */
export const DE_FOTO: readonly Estilo[] = ["realista", "natural", "hiperreal", "blanco-negro"];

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

export function exigirWan2gp() {
  if (revisarWan2gp().falta) throw new Error("Falta instalar Wan2GP: ve a Sistema y pulsa «Instalar» en «Wan2GP».");
}

const propuestaPara = (p: PedidoModelo) => crearPropuesta({ pedido: Pedido.parse({ descripcion: descripcionModelo(p), estilo: p.estilo }) });

/** Pone en la fila los retratos para elegir; el avance se lee en `/api/avatares/propuestas`. */
export async function pedirOpciones(pedido: PedidoModelo) {
  const propuesta = await propuestaPara(pedido);
  const t = await encolar(null, "avatar.proponer", { propuesta });
  return { propuesta, trabajo: t.id };
}

/** Pasa a «Avatares» el retrato elegido. Sólo vale si salió de este mismo pedido: así sigue siendo una persona inventada. */
async function guardarElegida(pedido: PedidoModelo, { propuesta, toma }: NonNullable<PedidoModelo["elegida"]>) {
  const pr = await leerPropuesta(propuesta);
  if (!pr || pr.foto || pr.pedido.descripcion !== descripcionModelo(pedido) || pr.pedido.estilo !== pedido.estilo) {
    throw new Error("Esa opción ya no corresponde a lo que elegiste: pide opciones nuevas.");
  }
  // Otro video con la misma opción usa el avatar que ya quedó, sin repetirlo.
  const retrato = await fs.readFile(path.join(dirDatos(), pr.tomas.find((t) => path.basename(t) === `toma-${toma}.png`) ?? "")).catch(() => null);
  for (const a of await listarAvatares()) {
    if (retrato && a.descripcion === pr.pedido.descripcion && retrato.equals(await fs.readFile(rutaRetrato(a.id)).catch(() => Buffer.alloc(0)))) return a;
  }
  return guardarAvatar(propuesta, toma, `Modelo ${TEMAS[pedido.tema].nombre}`);
}

async function avatarQuePosa(id: string) {
  const avatar = await leerAvatar(id);
  const persona = personaDe(avatar);
  if (!persona) throw new Error(`«${avatar.nombre}» no puede posar aquí: sólo quien se creó en «Video de modelo» y no tiene retoques.`);
  return { avatar, persona };
}

/** Crea el proyecto y lo pone en la fila; la música y el video final siguen solos. */
export async function pedirVideoModelo(pedido: PedidoModelo) {
  let avatar = undefined as Avatar | undefined;
  if (pedido.avatar) {
    const quienPosa = await avatarQuePosa(pedido.avatar);
    avatar = quienPosa.avatar;
    pedido = { ...pedido, ...quienPosa.persona };
  } else if (pedido.elegida) avatar = await guardarElegida(pedido, pedido.elegida);
  const nombre = `Video de modelo: ${TEMAS[pedido.tema].nombre}`;
  const slug = slugDe(nombre);
  await crearCarpetas(slug);
  // Con el retrato ya puesto, el trabajo se salta ese paso.
  if (avatar) {
    const dir = path.join(dirDatos(), slug, "build", "modelo");
    await fs.mkdir(dir, { recursive: true });
    await fs.copyFile(rutaRetrato(avatar.id), path.join(dir, "retrato.png"));
  }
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
export async function crearVideoModelo(ctx: ContextoPlano, proyectoId: string, pedido: PedidoModelo, alEmpezar: (etapa: string, avance: number, hasta?: number) => Promise<void>) {
  const dir = path.join(ctx.dir, "build", "modelo");
  await fs.mkdir(dir, { recursive: true });

  const retrato = path.join(dir, "retrato.png");
  await alEmpezar("Creando a tu modelo", 0.02, 0.12);
  await hacer(retrato, async (parcial) => {
    const propuesta = await propuestaPara(pedido);
    const { tomas } = await generarPropuesta(ctx, propuesta);
    if (!tomas.length) throw new Error("No salió ningún retrato. Pulsa «Volver a intentar».");
    const [mejor] = elegirMejores(await notasDeCara(ctx, dirDatos(), tomas), 1);
    const numero = Number(path.basename(tomas[mejor! - 1]!).match(/\d+/)![0]);
    const avatar = await guardarAvatar(propuesta, numero, `Modelo ${TEMAS[pedido.tema].nombre}`);
    await fs.copyFile(rutaRetrato(avatar.id), parcial);
  });

  const poses = posesPara(pedido.imagenes);
  const foto = (n: number) => path.join(dir, `foto-${n}.png`);
  // Si el lote se corta con algunas ya hechas (falta de RAM), una segunda vuelta hace sólo las que faltan.
  for (let vuelta = 1; ; vuelta++) {
    const hechas = await fs.readdir(dir);
    const faltan = poses.map((pose, i) => ({ pose, n: i + 1 })).filter(({ n }) => !hechas.includes(`foto-${n}.png`));
    if (!faltan.length) break;
    if (vuelta > 2) throw new Error(`Faltaron ${faltan.length} de ${poses.length} fotos. Pulsa «Volver a intentar»: sólo se hacen las que faltan.`);
    await alEmpezar(vuelta === 1 ? "Haciendo sus fotos" : "Haciendo las fotos que faltan", 0.12, 0.3);
    const semilla = randomInt(1_000_000_000);
    const rutas = await generarImagenesLote({
      ...ctx, instalacion: instalacionWan2gp(), dirCorrida: path.join(dir, "wan2gp", new Date().toISOString().replace(/[:.]/g, "-")),
      ajustes: faltan.map(({ pose, n }) => ({ ...ajustesEdicion(promptFoto(pedido, pose.foto), [retrato], semilla + n), resolution: RESOLUCION_CUADRO[pedido.formato] })),
    });
    for (const [i, { n }] of faltan.entries()) {
      const ruta = rutas[i];
      if (ruta) await hacer(foto(n), (parcial) => correr(FFMPEG, ["-v", "error", "-y", "-i", ruta, "-frames:v", "1", parcial]));
    }
  }

  await alEmpezar("Eligiendo las mejores fotos", 0.3);
  const elegidas = elegirMejores(await notasDeCara(ctx, dir, poses.map((_, i) => `foto-${i + 1}.png`)), ELEGIDAS);
  ctx.log(`Fotos elegidas: ${elegidas.join(", ")} de ${poses.length}`);

  const tomas: { ruta: string; prompt: string }[] = [];
  for (const [i, n] of elegidas.entries()) {
    await alEmpezar(`Animando la foto ${i + 1} de ${elegidas.length}`, 0.32 + (0.6 * i) / elegidas.length, 0.32 + (0.6 * (i + 1)) / elegidas.length);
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
  rasgos: IDS_RASGOS.map((id) => ({ id, valores: Object.keys(RASGOS[id]) })),
  cantidades: CANTIDADES,
  estilos: Object.entries(ESTILOS).map(([id, e]) => ({ id: id as Estilo, nombre: e.nombre as string })),
  modelos: modelosVideoModelo().map((m) => ({ id: m.id, nombre: m.nombre, descripcion: m.descripcion, minutos: m.minutos })),
});
export type OpcionesVideoModelo = ReturnType<typeof opcionesVideoModelo>;
