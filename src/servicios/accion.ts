/**
 * «Nuevo → Una escena de acción»: la persona cuenta algo que pasa («un gato corre por un techo y salta a la
 * piscina») y se ve pasar, en video, sin narrador ni fotos con zoom.
 *
 * La IA reparte la acción en tomas de 5 s, como se filma de verdad: cada una con su propio cuadro de inicio,
 * nítido y ya en movimiento. El primero lo dibuja un modelo de imagen; los demás, Qwen Edit a partir de ése, para
 * que sean el mismo sujeto y el mismo lugar. Wan 2.2 I2V 14B los anima. (Seguir desde el último cuadro de la
 * toma anterior heredaba el sujeto borroso o tapado por el agua, y la escena se deformaba.) Todo queda en `build/accion/`: al volver a intentar, lo ya hecho no se repite.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { randomInt } from "node:crypto";
import { CINE, dirigir, type Cine } from "@/lib/cine";
import { conEnsayo, PlanAccion, SEGUNDOS_TOMA, type PedidoAccion, type PlanEnsayado } from "@/lib/accion";
import { ajustesEdicion } from "@/lib/avatares";
import { ALTURAS_TOMA, PERSECUCION, COSAS, FIGURAS, fraseCamara, MOVIMIENTOS_TOMA, PLANOS_TOMA, tomasAlReves } from "@/lib/ensayo";
import { crearCarpetas, describirAsset, guardarProyecto, registrarAssetsEnDb } from "@/lib/almacen";
import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import { VIDEO_LIBRE } from "@/lib/video-libre";
import { SCHEMA_VERSION, validarProyecto, type Asset, type Escena, type Formato } from "@/lib/esquema";
import { metricas } from "@/lib/formatos";
import { ajustesGuia, crearGuia, pasosCamara } from "@/lib/guia-camara";
import { FLUIDO_X2, FLUIDO_X4, LIGHTNING_ACCION, LIGHTNING_I2V } from "@/lib/lightning";
import { ajustesImagen, modeloImagen } from "@/lib/modelos-imagen";
import { obtenerPlantilla } from "@/lib/plantillas";
import { correr } from "@/lib/proceso";
import { dirProyecto, FFMPEG } from "@/lib/rutas";
import { NEGATIVO_REALISTA, PROMPT_DESENFOQUE } from "@/lib/setup-video";
import { ajustesWan2gp, cuadrosPara, generarImagenes, generarImagenesLote, generarPlano, instalacionWan2gp, modeloPlano, Wan2gpColgado, type AjustesWan2gp } from "@/lib/wan2gp";
import { RESOLUCION_CUADRO } from "./actuar";
import { MODELO_GANCHOS } from "./ganchos";
import { pedirJson, type OpcionesLlm } from "./llm-local";
import { imagenElegida } from "./modelos-ia";
import type { ContextoPlano } from "./plano";
import { slugDe } from "./servicios";

/** El que se ve más real de los que ya usa Geeper; manda el que la persona haya elegido para sus videos. */
const IMAGEN_POR_DEFECTO = "qwen2512";
/** Wan 2.2 14B; si no puede, el 5B (menos detalle, pero también se mueve). */
const MODELOS = ["i2v", "rapido"] as const;
/** Más detalle que los 480 de siempre; sigue entrando en 16 GB con el manejo de memoria de Wan2GP. */
export const RESOLUCION_ACCION: Record<Formato, string> = { "9:16": "544x960", "16:9": "960x544", "1:1": "720x720" };
/** Sin «blurry»: el desenfoque del movimiento se pide, y se contradicen. */
const NEGATIVO_ACCION = `${NEGATIVO_REALISTA.replace("blurry, ", "")}, slow motion, static, frozen pose, extra limbs, extra legs, duplicated subject, walking backwards`;

const opciones = (o: object) => Object.keys(o).map((k) => `"${k}"`).join("|");
const FORMA = (tomas: number) => ({
  sujeto: "...", lugar: "...", maqueta: { figura: "...", largo: 0, cosas: [{ forma: "...", x: 0, z: 0, ancho: 0, alto: 0, fondo: 0 }], otros: [{ quien: "...", figura: "...", largo: 0 }] },
  tomas: Array.from({ length: tomas }, () => ({ cuadro: "...", movimiento: "...", camara: { plano: "...", altura: "...", mueve: "..." }, recorrido: [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }], otros: [[{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }]] })),
});

export function promptPlanAccion(que: string, tomas: number, cine?: Cine): string {
  return [
    cine ? `Plan these shots in order, adapting the staging to the requested subject. Match scale and action across cuts. ${CINE[cine].map(t => t.segundos + "s " + t.accion + " (" + fraseCamara(t.camara) + ")").join("; ")}` :
    `Plan a photorealistic action scene filmed as exactly ${tomas} shot(s) of ${SEGUNDOS_TOMA} seconds each, joined with straight cuts like a real film. Every shot is animated from its own still picture.`,
    'Write "sujeto": who does the action, with fixed visible details (kind, colors, build; for people also age, hair and clothes; the vehicle and its color). The pictures only know what you write here.',
    'Write "lugar": the place, the light, and where each thing is. Only what the request names or clearly needs. If the subject jumps, falls or arrives somewhere, that destination is directly in its path, with nothing in between.',
    'Write "tomas", one entry per shot, in order:',
    cine ? '- "cuadro": match the camera direction and framing given for this shot, with the subject visible.' : '- "cuadro": the still picture the shot starts from. The subject is ALREADY in the middle of the action and moving, sharp, whole body visible, never hidden behind anything. Wide or medium-wide side view with free space ahead.',
    '- "movimiento": at most 60 words on what moves during those seconds: the body mechanics and weight, where it goes, and the real physical effect on what it touches. At real speed, never slow motion. Do not mention the camera here.',
    `- "camara": {"plano": ${opciones(PLANOS_TOMA)}, "altura": ${opciones(ALTURAS_TOMA)}, "mueve": ${opciones(MOVIMIENTOS_TOMA)}}. Pick what shows this moment best; "sigue" (tracking alongside) for a subject that travels. Consecutive shots differ in "plano" or "altura".`,
    '- "recorrido": 2 to 6 points {"x","y","z"} in meters, equally spaced in time, with the path of the subject\'s feet or wheels in this shot. x is screen left to right, y is height above the ground, z is toward the viewer. Same coordinates in every shot; the next shot goes on from about where the last one ended.',
    `Write "maqueta", the same place as simple blocks for a rehearsal: "figura" (what the subject is, exactly one of these words: ${FIGURAS.join("|")}; "animal" for a cat, a dog or any four-legged animal, "ave" for birds, "persona" only for people, "moto" for a motorcycle), "largo" (its longest side in meters, real size) and "cosas" (at most 6 fixed things that matter: "forma" ${COSAS.join("|")}, center "x" and "z", "ancho" along x, "alto", "fondo" along z). Things rest on the ground. If the subject moves on top of something raised, include it as a "bloque" right under its path, and y is the height of that block.`,
    'Everything else that travels goes in "otros" of "maqueta", at most 2: {"quien" (what it is and its look, in English), "figura" with the same words, "largo"}. If the request names two moving things (one chases the other, two race, someone throws a ball), one is the subject and the other MUST be in "otros"; only when nothing else moves is it []. Then "otros" of every shot has one path for each of them, in the same order, written like "recorrido" (a list of lists of points): a pursuer stays behind the subject, a rival beside it with a smaller z. Describe them in "cuadro" and "movimiento" too.',
    tomas === 1
      ? "The single shot must start close enough to the main moment to complete it on screen."
      : "Split the action so each shot has one clear movement: the approach, then the main moment with its result. A jump and its complete landing belong to the same shot. If the request only names an ongoing activity, every shot keeps showing that same activity from another distance: do not invent a jump, an accident or an ending.",
    "Keep the subject moving in the same screen direction (for example always left to right) and at full speed in every shot: it never stops, turns back or slows down unless the scene asks for it.",
    "Do only what the scene asks for. Write every value in English, even if the request is in another language. Nobody speaks. No text, logos or brands. Do not add people or animals that were not asked for.",
    `Scene requested: ${JSON.stringify(que)}`,
    `Answer with JSON only, with exactly ${tomas} item(s) in "tomas": ${JSON.stringify(FORMA(tomas))}`,
  ].join("\n");
}

const sinPunto = (s: string) => s.trim().replace(/[.\s]+$/, "");

/** La foto con la que empieza la toma `i` (desde 0). Las que siguen a la primera se dibujan a partir de ella. */
export function promptCuadro(plan: PlanAccion, i: number): string {
  const { cuadro, camara } = plan.tomas[i]!;
  const partes = i === 0
    ? [cuadro, `Subject: ${sinPunto(plan.sujeto)}`]
    : [`New photo of the same subject from the picture, seconds later, in the same place with the same light. ${cuadro}`, `Keep the same identity, colors and markings: ${sinPunto(plan.sujeto)}`];
  if (camara?.mueve === "persigue") partes.unshift(PERSECUCION);
  return [...partes, ...(camara ? [`${PLANOS_TOMA[camara.plano]}, ${ALTURAS_TOMA[camara.altura]}`] : []), `Place: ${sinPunto(plan.lugar)}`, "Real action photograph, fast shutter, sharp subject, correct anatomy, one single picture"].map(sinPunto).join(". ");
}

export function promptMovimiento(plan: PlanAccion, i: number): string {
  const { movimiento, camara } = plan.tomas[i]!;
  return `${sinPunto(movimiento)}. ${camara ? `${fraseCamara(camara)}. ` : ""}Subject: ${sinPunto(plan.sujeto)}. One continuous shot at natural real-time speed, continuous fluid motion with real weight, ${PROMPT_DESENFOQUE}, real footage, true-to-life colors`;
}

/** Reparte la acción en tomas, con su ensayo. Si una toma va hacia el lado contrario que las demás, lo pide una vez más. */
export async function planearAccion({ que, tomas, cine }: Pick<PedidoAccion, "que" | "tomas"> & { cine?: Cine }, op: Partial<OpcionesLlm> = {}): Promise<PlanEnsayado> {
  const esquema = PlanAccion.refine((x) => x.tomas.length === tomas, `Tienen que ser ${tomas} tomas`);
  const pedir = async (extra = "") => {
    const { datos } = await pedirJson(MODELO_GANCHOS, promptPlanAccion(que, tomas, cine) + extra, esquema, {
      tarea: "planear la escena de acción", nube: "pensar", eleccion: "guion", temperatura: 0.5, ...op,
    });
    // La duración la decide la secuencia, nunca el texto generado.
    return conEnsayo({ ...datos, tomas: datos.tomas.map(t => ({ ...t, segundos: undefined })) });
  };
  const plan = await pedir();
  if (cine) return dirigir(plan, cine);
  if (!tomasAlReves(plan).length) return plan;
  const otro = await pedir("\nYour previous answer changed the screen direction between shots. The path must advance toward the same side (x) in every shot.").catch(() => plan);
  return tomasAlReves(otro).length ? plan : otro;
}

/** Crea el proyecto y lo pone en la fila. */
export async function pedirAccion(pedido: PedidoAccion) {
  const slug = slugDe(pedido.que);
  await crearCarpetas(slug);
  const p = await db.proyecto.create({
    data: { slug, nombre: pedido.que.slice(0, 120), tema: pedido.que, formato: pedido.formato, plantilla: VIDEO_LIBRE, estado: "generando" },
  });
  await encolar(p.id, "accion.crear", { pedido });
  return p;
}

const existe = (ruta: string) => fs.access(ruta).then(() => true, () => false);
const ffmpeg = (args: string[]) => correr(FFMPEG, ["-v", "error", "-y", ...args]);

/** Escribe `destino` de una sola vez: un corte a mitad no deja un archivo que parezca terminado. */
export async function hacer(destino: string, crear: (parcial: string) => Promise<unknown>) {
  if (await existe(destino)) return;
  const parcial = path.join(path.dirname(destino), `parcial-${path.basename(destino)}`);
  await crear(parcial);
  await fs.rename(parcial, destino);
}

const rutaToma = (dir: string, n: number) => path.join(dir, `toma-${n}.mp4`);

/** Anima `imagen` en `toma-<n>.mp4` (usa la GPU), si no estaba ya. Si un modelo no puede, prueba con el siguiente. */
export async function filmarToma(ctx: ContextoPlano, t: { dir: string; n: number; prompt: string; formato: Formato; imagen: string; segundos: number; modelos: readonly string[]; /** Lo que cambia en el I2V 14B (la acción usa más pasos y más resolución). */ i2v?: AjustesWan2gp; negativo?: string; /** Cómo pasar lo filmado a la toma. */ guardar?: typeof normalizar }): Promise<string> {
  const ruta = rutaToma(t.dir, t.n);
  await hacer(ruta, async (parcial) => {
    for (const id of t.modelos) {
      const modelo = modeloPlano(id);
      const extra = id === "i2v" ? { ...LIGHTNING_I2V, ...FLUIDO_X4, ...t.i2v } : FLUIDO_X2;
      const ajustes = { ...ajustesWan2gp(modelo, { prompt: t.prompt, formato: t.formato, segundos: t.segundos, imagen: t.imagen, negativo: t.negativo ?? NEGATIVO_REALISTA }), ...extra };
      try {
        const video = await generarPlano({ ...ctx, instalacion: instalacionWan2gp(), ajustes, dirCorrida: path.join(t.dir, `toma-${t.n}-${id}`) });
        return await (t.guardar ?? normalizar)(video, parcial, t.formato);
      } catch (e) {
        if (ctx.signal?.aborted || e instanceof Wan2gpColgado || id === t.modelos.at(-1)) throw e;
        ctx.log(`Toma ${t.n}: ${modelo.nombre} no pudo (${e instanceof Error ? e.message.split("\n")[0] : e}); pruebo con el modelo más liviano.`);
      }
    }
  });
  return ruta;
}

const PLAN = "plan.json";
/** El plan de un video que se está filmando, para mirar su ensayo mientras tanto. Null si aún no hay. */
export async function planDeProyecto(id: string): Promise<{ plan: PlanEnsayado; formato: Formato } | null> {
  const p = await db.proyecto.findUnique({ where: { id }, select: { slug: true, formato: true } });
  if (!p) return null;
  const crudo = await fs.readFile(path.join(dirProyecto(p.slug), "build", "accion", PLAN), "utf8").catch(() => null);
  return crudo ? { plan: conEnsayo(PlanAccion.parse(JSON.parse(crudo))), formato: p.formato as Formato } : null;
}

/** Lo que hace que Wan siga la cámara del ensayo en la toma `i`. Si falla, conserva las tomas terminadas. */
async function guiaDe(ctx: ContextoPlano, plan: PlanAccion, i: number, foto: string, dir: string): Promise<AjustesWan2gp> {
  const modelo = modeloPlano("i2v");
  try {
    const g = await crearGuia(foto, dir, pasosCamara(conEnsayo(plan), i, cuadrosPara(modelo, plan.tomas[i]!.segundos ?? SEGUNDOS_TOMA)), modelo.fps, ctx);
    ctx.log(`Toma ${i + 1}: la cámara sigue el ensayo (${Math.round(g.atado * 100)} % del cuadro).`);
    return ajustesGuia(g);
  } catch (e) {
    if (ctx.signal?.aborted) throw e;
    throw new Error(`Toma ${i + 1}: no se pudo seguir la cámara del ensayo. ${e instanceof Error ? e.message.split("\n")[0] : e}`, { cause: e });
  }
}

/** Hace las tomas que falten (usa la GPU). Devuelve sus rutas y con qué modelo salió cada una. */
async function filmar(ctx: ContextoPlano, pedido: PedidoAccion, dir: string, alEmpezar: (etapa: string, avance: number, hasta?: number) => Promise<void>) {
  await fs.mkdir(dir, { recursive: true });
  const instalacion = instalacionWan2gp();
  const rutaPlan = path.join(dir, PLAN);
  await alEmpezar("Pensando la escena", 0.01);
  await hacer(rutaPlan, async (parcial) => {
    const plan = pedido.plan ? conEnsayo(pedido.plan) : await planearAccion(pedido, { esperarGpu: true, signal: ctx.signal, avisar: ctx.log });
    await fs.writeFile(parcial, JSON.stringify(plan, null, 2));
  });
  const plan = PlanAccion.parse(JSON.parse(await fs.readFile(rutaPlan, "utf8")));
  ctx.log(`Plan: ${JSON.stringify(plan)}`);

  const cuadro = (n: number) => path.join(dir, `cuadro-${n}.png`);
  await alEmpezar("Dibujando el primer cuadro", 0.05, 0.1);
  await hacer(cuadro(1), async (parcial) => {
    const elegido = await imagenElegida("imagen-video");
    const id = elegido && !modeloImagen(elegido).nube ? elegido : IMAGEN_POR_DEFECTO;
    const [ruta] = await generarImagenes({ ...ctx, instalacion, ajustes: ajustesImagen(id, promptCuadro(plan, 0), pedido.formato, randomInt(1_000_000_000)), dirCorrida: path.join(dir, "imagen") });
    await ffmpeg(["-i", ruta!, "-frames:v", "1", parcial]);
  });

  const faltan: number[] = [];
  for (let n = 2; n <= plan.tomas.length; n++) if (!(await existe(cuadro(n)))) faltan.push(n);
  if (faltan.length) {
    await alEmpezar("Dibujando las otras tomas", 0.1, 0.15);
    const semilla = randomInt(1_000_000_000);
    const rutas = await generarImagenesLote({
      ...ctx, instalacion, dirCorrida: path.join(dir, "cuadros", String(semilla)),
      ajustes: faltan.map((n) => ({ ...ajustesEdicion(promptCuadro(plan, n - 1), [cuadro(1)], semilla + n), resolution: RESOLUCION_CUADRO[pedido.formato] })),
    });
    for (const [i, n] of faltan.entries()) {
      const ruta = rutas[i];
      if (ruta) await hacer(cuadro(n), (parcial) => ffmpeg(["-i", ruta, "-frames:v", "1", parcial]));
    }
    if (rutas.some((r) => !r)) throw new Error("No salió el dibujo de una de las tomas. Pulsa «Volver a intentar»: sólo se hace lo que falta.");
  }

  const tomas: { ruta: string; prompt: string }[] = [];
  for (const i of plan.tomas.keys()) {
    const n = i + 1;
    const prompt = promptMovimiento(plan, i);
    await alEmpezar(`Filmando la toma ${n} de ${plan.tomas.length}`, 0.15 + (0.78 * i) / plan.tomas.length, 0.15 + (0.78 * n) / plan.tomas.length);
    const guia = pedido.seguirCamara && !(await existe(rutaToma(dir, n))) ? await guiaDe(ctx, plan, i, cuadro(n), path.join(dir, `guia-${n}`)) : {};
    const ruta = await filmarToma(ctx, { dir, n, prompt, formato: pedido.formato, imagen: cuadro(n), segundos: plan.tomas[i]!.segundos ?? SEGUNDOS_TOMA, modelos: pedido.seguirCamara ? ["i2v"] : MODELOS, negativo: NEGATIVO_ACCION, i2v: { ...LIGHTNING_ACCION, resolution: RESOLUCION_ACCION[pedido.formato], ...guia } });
    tomas.push({ ruta, prompt });
  }
  return tomas;
}

/** Todas las tomas al mismo tamaño y a 30 cuadros por segundo, para unirlas sin saltos. El cuadro 0 repite la imagen de inicio. */
export async function normalizar(video: string, salida: string, formato: Formato, cuadros = "start_frame=1") {
  const { W, H } = metricas(formato);
  const filtro = `trim=${cuadros},setpts=PTS-STARTPTS,scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},setsar=1,fps=30`;
  await ffmpeg(["-i", video, "-an", "-vf", filtro, "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", salida]);
}

/** Guarda las tomas como un proyecto (una escena por toma, sin voz) con su video ya unido. */
export async function guardarAccion(ctx: Pick<ContextoPlano, "dir">, proyectoId: string, pedido: Pick<PedidoAccion, "formato">, tomas: { ruta: string; prompt: string; /** La de la imagen de inicio, si limita el uso del video. */ licencia?: string }[], nota = "Escena de acción") {
  const fila = await db.proyecto.findUniqueOrThrow({ where: { id: proyectoId } });
  const { datos } = await obtenerPlantilla(fila.plantilla);
  const assets: Record<string, Asset> = {};
  const escenas: Record<string, Escena> = {};
  const visual = [];
  const voz = [];
  for (const [i, t] of tomas.entries()) {
    const e = `e${String(i + 1).padStart(2, "0")}`;
    const [idToma, idSilencio] = [`toma-${e}`, `silencio-${e}`];
    await fs.copyFile(t.ruta, path.join(ctx.dir, "assets", `${idToma}.mp4`));
    const toma = await describirAsset(ctx.dir, `assets/${idToma}.mp4`, {
      id: idToma, tipo: "video", source: "wan", licencia: ["Apache-2.0 (Wan 2.2); generado con WanGP (citar a WanGP si se vende el video)", t.licencia].filter(Boolean).join("; "),
      regenerar: { motor: "wan2gp", prompt: t.prompt, origen: "accion" },
    });
    const duracion = toma.duracion;
    if (!duracion) throw new Error(`La toma ${i + 1} salió vacía. Pulsa «Volver a intentar».`);
    // El editor necesita una voz por escena: aquí es silencio.
    await ffmpeg(["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", String(duracion), "-c:a", "pcm_s16le", path.join(ctx.dir, "assets", `${idSilencio}.wav`)]);
    assets[idToma] = toma;
    assets[idSilencio] = await describirAsset(ctx.dir, `assets/${idSilencio}.wav`, { id: idSilencio, tipo: "audio", source: "archivo", licencia: "propia: silencio", regenerar: { origen: "accion" } });
    escenas[e] = { id: e, texto: "", palabras: [], correcciones: [], recortes: [] };
    visual.push({ id: `vis-${e}`, asset: idToma, escena: e, rango: { inicio: 0, duracion } });
    voz.push({ id: `voz-${e}`, asset: idSilencio, escena: e, rango: { inicio: 0, duracion } });
  }
  const proyecto = validarProyecto({
    schemaVersion: SCHEMA_VERSION, id: proyectoId, nombre: fila.nombre, tema: fila.tema, formato: pedido.formato, plantilla: fila.plantilla, fps: 30,
    voz: { ...datos.voz, acento: "latino" }, guion: { texto: "" }, assets, escenas,
    pistas: [{ id: "visual", tipo: "video", clips: visual }, { id: "voz", tipo: "audio", clips: voz }],
  });
  const version = await guardarProyecto(proyectoId, proyecto, nota);
  await registrarAssetsEnDb(proyectoId, proyecto);
  const { perfil } = metricas(pedido.formato);
  const ruta = path.join("renders", `v${version}-${perfil}.mp4`);
  await fs.mkdir(path.join(ctx.dir, "renders"), { recursive: true });
  const n = tomas.length;
  await ffmpeg([
    ...tomas.flatMap((t) => ["-i", t.ruta]), "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
    "-filter_complex", `${tomas.map((_, i) => `[${i}:v]`).join("")}concat=n=${n}:v=1:a=0[v]`,
    "-map", "[v]", "-map", `${n}:a`, "-shortest", "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", path.join(ctx.dir, ruta),
  ]);
  const duracion = visual.reduce((s, c) => s + c.rango.duracion, 0);
  await db.render.create({ data: { proyectoId, versionNumero: version, perfil, ruta, estado: "renderizado", duracion, segundos: 0 } });
  await db.proyecto.update({ where: { id: proyectoId }, data: { estado: "ensamblado" } });
  return { version, tomas: n };
}

/** El trabajo «accion.crear» completo. */
export async function crearAccion(ctx: ContextoPlano, proyectoId: string, pedido: PedidoAccion, alEmpezar: (etapa: string, avance: number, hasta?: number) => Promise<void>) {
  const tomas = await filmar(ctx, pedido, path.join(ctx.dir, "build", "accion"), alEmpezar);
  await alEmpezar("Uniendo las tomas", 0.95);
  return guardarAccion(ctx, proyectoId, pedido, tomas);
}
