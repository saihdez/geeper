/**
 * «Nuevo → Una escena de acción»: la persona cuenta algo que pasa («un gato corre por un techo y salta a la
 * piscina») y se ve pasar, en video, sin narrador ni fotos con zoom.
 *
 * La IA reparte la acción en tomas de 5 s; un modelo de imagen dibuja el primer cuadro y Wan 2.2 I2V 14B lo
 * anima. Cada toma empieza en el último cuadro de la anterior: así el sujeto y el lugar son los mismos de
 * principio a fin. Todo queda en `build/accion/`: al volver a intentar, lo ya hecho no se repite.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { randomInt } from "node:crypto";
import { z } from "zod";
import { SEGUNDOS_TOMA, type PedidoAccion } from "@/lib/accion";
import { crearCarpetas, describirAsset, guardarProyecto, registrarAssetsEnDb } from "@/lib/almacen";
import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import { VIDEO_LIBRE } from "@/lib/video-libre";
import { SCHEMA_VERSION, validarProyecto, type Asset, type Escena, type Formato } from "@/lib/esquema";
import { metricas } from "@/lib/formatos";
import { FLUIDO_X2, LIGHTNING_I2V } from "@/lib/lightning";
import { ajustesImagen, modeloImagen } from "@/lib/modelos-imagen";
import { obtenerPlantilla } from "@/lib/plantillas";
import { correr } from "@/lib/proceso";
import { FFMPEG } from "@/lib/rutas";
import { NEGATIVO_REALISTA, PROMPT_DESENFOQUE } from "@/lib/setup-video";
import { ajustesWan2gp, generarImagenes, generarPlano, instalacionWan2gp, modeloPlano, Wan2gpColgado } from "@/lib/wan2gp";
import { MODELO_GANCHOS } from "./ganchos";
import { pedirJson } from "./llm-local";
import { imagenElegida } from "./modelos-ia";
import type { ContextoPlano } from "./plano";
import { slugDe } from "./servicios";

/** El que se ve más real de los que ya usa Geeper; manda el que la persona haya elegido para sus videos. */
const IMAGEN_POR_DEFECTO = "qwen2512";
/** Wan 2.2 14B; si no puede, el 5B (menos detalle, pero también se mueve). */
const MODELOS = ["i2v", "rapido"] as const;

export const PlanAccion = z.object({
  /** El primer cuadro, justo antes de la acción (inglés). */
  inicio: z.string().trim().min(20),
  /** Qué se mueve en cada toma, en orden (inglés). */
  tomas: z.array(z.string().trim().min(15)).min(1),
});
export type PlanAccion = z.infer<typeof PlanAccion>;

export function promptPlanAccion(que: string, tomas: number): string {
  return [
    `Plan one continuous, photorealistic action scene of exactly ${tomas} shot(s) of ${SEGUNDOS_TOMA} seconds each. Shot 1 starts from a still picture; every later shot starts on the last frame of the previous one, with no cuts.`,
    'Write "inicio": the still picture just BEFORE the action. Describe the subject in detail (breed, colors, build), its whole body in a ready pose, and the place. Use a wide shot, side view, that already shows everything the action needs, including where it ends (for a jump into a pool: the roof edge AND the pool below), with free space in the direction of the movement.',
    'Write "tomas": one entry per shot, at most 70 words each. Say only what moves: the subject (named the same way in every shot), the full-body motion step by step with real weight and speed, and its physical effect (splash, dust, ripples). Add one simple camera move that follows the subject.',
    "Spread the action so the main moment is completed on screen and the last shot shows its result. Each shot must be doable in its seconds.",
    "English only. Nobody speaks. No text, logos or brands. Do not add people or animals that were not asked for.",
    `Scene requested: ${JSON.stringify(que)}`,
    'Answer with JSON only: {"inicio":"...","tomas":["..."]}',
  ].join("\n");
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

/** Anima `imagen` en `toma-<n>.mp4` (usa la GPU), si no estaba ya. Si un modelo no puede, prueba con el siguiente. */
export async function filmarToma(ctx: ContextoPlano, t: { dir: string; n: number; prompt: string; formato: Formato; imagen: string; segundos: number; modelos: readonly string[] }): Promise<string> {
  const ruta = path.join(t.dir, `toma-${t.n}.mp4`);
  await hacer(ruta, async (parcial) => {
    for (const id of t.modelos) {
      const modelo = modeloPlano(id);
      const extra = id === "i2v" ? { ...LIGHTNING_I2V, ...FLUIDO_X2 } : {};
      const ajustes = { ...ajustesWan2gp(modelo, { prompt: t.prompt, formato: t.formato, segundos: t.segundos, imagen: t.imagen, negativo: NEGATIVO_REALISTA }), ...extra };
      try {
        const video = await generarPlano({ ...ctx, instalacion: instalacionWan2gp(), ajustes, dirCorrida: path.join(t.dir, `toma-${t.n}-${id}`) });
        return await normalizar(video, parcial, t.formato);
      } catch (e) {
        if (ctx.signal?.aborted || e instanceof Wan2gpColgado || id === t.modelos.at(-1)) throw e;
        ctx.log(`Toma ${t.n}: ${modelo.nombre} no pudo (${e instanceof Error ? e.message.split("\n")[0] : e}); pruebo con el modelo más liviano.`);
      }
    }
  });
  return ruta;
}

/** Hace las tomas que falten (usa la GPU). Devuelve sus rutas y con qué modelo salió cada una. */
async function filmar(ctx: ContextoPlano, pedido: PedidoAccion, dir: string, alEmpezar: (etapa: string, avance: number) => Promise<void>) {
  await fs.mkdir(dir, { recursive: true });
  const instalacion = instalacionWan2gp();
  const rutaPlan = path.join(dir, "plan.json");
  await alEmpezar("Pensando la escena", 0.01);
  await hacer(rutaPlan, async (parcial) => {
    const esquema = PlanAccion.refine((x) => x.tomas.length === pedido.tomas, `Tienen que ser ${pedido.tomas} tomas`);
    const r = await pedirJson(MODELO_GANCHOS, promptPlanAccion(pedido.que, pedido.tomas), esquema, {
      tarea: "planear la escena de acción", nube: "pensar", eleccion: "guion", esperarGpu: true, temperatura: 0.5, signal: ctx.signal, avisar: ctx.log,
    });
    await fs.writeFile(parcial, JSON.stringify(r.datos, null, 2));
  });
  const plan = PlanAccion.parse(JSON.parse(await fs.readFile(rutaPlan, "utf8")));
  ctx.log(`Plan: ${JSON.stringify(plan)}`);

  const cuadro = (n: number) => path.join(dir, `cuadro-${n}.png`);
  await alEmpezar("Dibujando el primer cuadro", 0.05);
  await hacer(cuadro(1), async (parcial) => {
    const elegido = await imagenElegida("imagen-video");
    const id = elegido && !modeloImagen(elegido).nube ? elegido : IMAGEN_POR_DEFECTO;
    const [ruta] = await generarImagenes({ ...ctx, instalacion, ajustes: ajustesImagen(id, plan.inicio, pedido.formato, randomInt(1_000_000_000)), dirCorrida: path.join(dir, "imagen") });
    await ffmpeg(["-i", ruta!, "-frames:v", "1", parcial]);
  });

  const tomas: { ruta: string; prompt: string }[] = [];
  for (const [i, movimiento] of plan.tomas.entries()) {
    const n = i + 1;
    const prompt = `${movimiento.replace(/[.\s]+$/, "")}. ${PROMPT_DESENFOQUE}, real footage, true-to-life colors`;
    await alEmpezar(`Filmando la toma ${n} de ${plan.tomas.length}`, 0.1 + (0.8 * i) / plan.tomas.length);
    const ruta = await filmarToma(ctx, { dir, n, prompt, formato: pedido.formato, imagen: cuadro(n), segundos: SEGUNDOS_TOMA, modelos: MODELOS });
    if (n < plan.tomas.length) await hacer(cuadro(n + 1), (parcial) => ultimoCuadro(ruta, parcial));
    tomas.push({ ruta, prompt });
  }
  return tomas;
}

/** Todas las tomas al mismo tamaño y a 30 cuadros por segundo, para unirlas sin saltos. El cuadro 0 repite la imagen de inicio. */
export async function normalizar(video: string, salida: string, formato: Formato) {
  const { W, H } = metricas(formato);
  const filtro = `trim=start_frame=1,setpts=PTS-STARTPTS,scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos,crop=${W}:${H},setsar=1,fps=30`;
  await ffmpeg(["-i", video, "-an", "-vf", filtro, "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", salida]);
}

/** El último cuadro (con `-update` queda el último de los que se escriben en el mismo archivo). */
export const ultimoCuadro = (video: string, salida: string) => ffmpeg(["-sseof", "-0.5", "-i", video, "-update", "1", salida]);

/** Guarda las tomas como un proyecto (una escena por toma, sin voz) con su video ya unido. */
export async function guardarAccion(ctx: Pick<ContextoPlano, "dir">, proyectoId: string, pedido: Pick<PedidoAccion, "formato">, tomas: { ruta: string; prompt: string }[], nota = "Escena de acción") {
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
      id: idToma, tipo: "video", source: "wan", licencia: "Apache-2.0 (Wan 2.2); generado con WanGP (citar a WanGP si se vende el video)",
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
export async function crearAccion(ctx: ContextoPlano, proyectoId: string, pedido: PedidoAccion, alEmpezar: (etapa: string, avance: number) => Promise<void>) {
  const tomas = await filmar(ctx, pedido, path.join(ctx.dir, "build", "accion"), alEmpezar);
  await alEmpezar("Uniendo las tomas", 0.95);
  return guardarAccion(ctx, proyectoId, pedido, tomas);
}
