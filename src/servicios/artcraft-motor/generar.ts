/**
 * Lo que hace el worker con un pedido de ArtCraft: correr el modelo local con Wan2GP (toma su turno de la
 * tarjeta como todo lo demás) y guardar lo que salió como archivos del motor, que es de donde ArtCraft los
 * lee. Del registro de la corrida quedan los ajustes y la salida de Wan2GP; las imágenes y el video no se
 * guardan dos veces.
 */
import { randomInt } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { rutaSonidoLibre, sonidoLibre } from "@/lib/audio-libre";
import type { Contexto } from "@/lib/pasos";
import { correr } from "@/lib/proceso";
import { FFMPEG, FFPROBE } from "@/lib/rutas";
import { estiloEnIngles } from "../musica-ia";
import { quitarFondo } from "@/lib/quitar-fondo";
import { mejorarAudio } from "@/lib/voz-limpia";
import { sintetizarVoxcpm } from "@/lib/voces";
import { sintetizarEstudio } from "@/lib/voces-estudio";
import { sintetizarLatina } from "@/lib/voz-latina";
import { generarAudio, generarImagenes, generarPlano, instalacionWan2gp, type Avance } from "@/lib/wan2gp";
import { ajustesZona, pegarZona, prepararZona } from "@/lib/zona";
import { agrandarFoto } from "../agrandar-foto";
import { ajustesComparar } from "../comparar-imagenes";
import { rotular } from "../rotulo";
import { ajustesDelPlan, motorDelPlan, Plan, VOZ_KOKORO } from "./catalogo";
import { dirMotor, ES_TOKEN, guardarMedio, leerMedio, nuevoToken, quitarMedio, rutaArchivo } from "./medios";

export interface ContextoArtcraft extends Contexto {
  signal?: AbortSignal;
  alAvanzar?: (a: Avance) => void;
  /** El paso en curso, en palabras (los que no pasan por Wan2GP). */
  etapa?: (texto: string, avance: number) => unknown;
}

/** Para las pruebas: generar sin Wan2GP ni Kokoro. */
export interface Motores {
  imagenes: typeof generarImagenes;
  plano: typeof generarPlano;
  audio?: typeof generarAudio;
  voz?: typeof sintetizarLatina;
  /** Voces de estudio (Wan2GP) y voces guardadas (VoxCPM2): las dos usan la tarjeta. */
  estudio?: typeof sintetizarEstudio;
  voxcpm?: typeof sintetizarVoxcpm;
  ingles?: typeof estiloEnIngles;
  agrandar?: typeof agrandarFoto;
}

type PlanAudio = Extract<Plan, { clase: "audio" }>;
type PlanImagen = Extract<Plan, { clase: "image" }>;

/** Dice `plan.prompt` con su voz, sea rápida, de estudio o guardada, y deja el WAV. Las dos últimas toman su turno de la tarjeta. */
export async function decirVoz(ctx: ContextoArtcraft, plan: PlanAudio, wav: string, motores: Partial<Motores> = {}): Promise<void> {
  const voz = plan.voz ?? VOZ_KOKORO;
  const velocidad = plan.velocidad ?? 1;
  ctx.log(`Voz: ${motorDelPlan(plan)} (${voz}, velocidad ${velocidad}). Texto: ${plan.prompt}`);
  if (plan.motorVoz === "wan2gp") await (motores.estudio ?? sintetizarEstudio)(ctx, plan.prompt, voz, velocidad, plan.idioma ?? "es", wav);
  else if (plan.motorVoz === "voxcpm") await (motores.voxcpm ?? sintetizarVoxcpm)(ctx, plan.prompt, voz, velocidad, wav);
  else await (motores.voz ?? sintetizarLatina)(plan.prompt, voz, velocidad, wav, ctx.log);
}

/** Música (ACE-Step por Wan2GP), voz (Kokoro) o un sonido ya hecho, en un WAV de la corrida. */
async function generarSonido(ctx: ContextoArtcraft, plan: PlanAudio, dirCorrida: string, motores: Motores): Promise<string> {
  await fs.mkdir(dirCorrida, { recursive: true });
  const wav = path.join(dirCorrida, `${plan.modo}.wav`);
  if (plan.modo === "sonido") {
    const s = sonidoLibre(plan.sonido ?? "");
    if (!s) throw new Error("Ese sonido ya no está. Vuelve a pedirlo.");
    ctx.log(`Sonido: ${s.nombre} (${s.id})`);
    await correr(FFMPEG, ["-v", "error", "-y", "-i", rutaSonidoLibre(s), "-ar", "48000", "-ac", "2", wav]);
    return wav;
  }
  if (plan.modo === "mejorar") {
    const m = await leerMedio(plan.grabacion ?? "");
    if (!m) throw new Error("La grabación ya no está. Vuelve a elegirla.");
    await mejorarAudio(rutaArchivo(m), wav, plan.mejora ?? "voz", ctx.log);
    // Era la copia que se subió para esto; la persona conserva la suya.
    if (m.interno) await quitarMedio(m.token);
    return wav;
  }
  if (plan.modo === "voz") {
    await decirVoz(ctx, plan, wav, motores);
    return wav;
  }
  if (plan.descripcion) {
    // Lo que escribió la persona en español, al inglés del modelo, delante del estilo elegido.
    const ingles = await (motores.ingles ?? estiloEnIngles)(plan.descripcion, ctx);
    plan = { ...plan, estilo: [ingles, plan.estilo].filter(Boolean).join(", ") };
  }
  const ajustes = ajustesDelPlan(plan, { referencias: [] }, randomInt(2_147_483_647));
  ctx.log(`ArtCraft: ACE-Step, ${ajustes.duration_seconds} s. Estilo: ${ajustes.alt_prompt}`);
  const cruda = await (motores.audio ?? generarAudio)({ instalacion: instalacionWan2gp(), ajustes, dirCorrida, signal: ctx.signal, log: ctx.log, alAvanzar: ctx.alAvanzar });
  // Lo que deje Wan2GP (mp3, flac…) pasa a WAV: es lo que se guarda y lo que ArtCraft sabe reproducir.
  await correr(FFMPEG, ["-v", "error", "-y", "-i", cruda, "-ar", "48000", "-ac", "2", wav]);
  return wav;
}

async function rutaDe(token: string): Promise<string> {
  const m = await leerMedio(token);
  if (!m || m.clase !== "image") throw new Error("Ya no está una de las imágenes del pedido. Vuelve a pedirlo desde ArtCraft.");
  return rutaArchivo(m);
}

async function medidasDeImagen(ruta: string): Promise<[number, number]> {
  const { stdout } = await correr(FFPROBE, ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", ruta]);
  return stdout.trim().split(",").map(Number) as [number, number];
}

async function agrandarParaEstudio(ctx: ContextoArtcraft, plan: PlanImagen, trabajo: string, dirCorrida: string, agrandar: typeof agrandarFoto): Promise<{ medios: string[] }> {
  const original = await leerMedio(plan.referencias[0] ?? "");
  if (!original || original.clase !== "image") throw new Error("Ya no está la foto. Elige otra y vuelve a pedirlo.");
  await fs.mkdir(dirCorrida, { recursive: true });
  const salida = path.join(dirCorrida, "nitida.png");
  const [ancho, alto] = await medidasDeImagen(rutaArchivo(original));
  let ultima = "";
  try {
    await agrandar({ ...ctx, avanzar: (a) => { if (a.etapa !== ultima) void ctx.etapa?.((ultima = a.etapa), a.avance); } }, trabajo, { ruta: rutaArchivo(original), ancho, alto }, randomInt(2_147_483_647), salida);
    const m = await guardarMedio({ ruta: salida }, { origen: "generado", prompt: plan.prompt, modelo: plan.modelo, motor: motorDelPlan(plan), trabajo });
    return { medios: [m.token] };
  } finally {
    await fs.rm(salida, { force: true });
  }
}

async function audioParaArtcraft(ctx: ContextoArtcraft, plan: PlanAudio, trabajo: string, dirCorrida: string, motores: Motores): Promise<{ medios: string[] }> {
  const wav = await generarSonido(ctx, plan, dirCorrida, motores);
  const m = await guardarMedio({ ruta: wav }, { origen: "generado", prompt: plan.prompt, modelo: plan.modelo, motor: motorDelPlan(plan), trabajo, ...(plan.nombre ? { nombre: plan.nombre } : {}) });
  await fs.rm(wav, { force: true });
  ctx.log(`ArtCraft: listo el audio (${m.token})`);
  return { medios: [m.token] };
}

/** El mismo pedido con cada modelo, de a uno. */
async function generarComparadas(ctx: ContextoArtcraft, op: Parameters<Motores["imagenes"]>[0], comparar: ReturnType<typeof ajustesComparar>, motores: Motores): Promise<string[]> {
  const salidas: string[] = [];
  for (const [i, c] of comparar.entries()) {
    ctx.log(`Comparar: ${c.nombre} (${c.ajustes.model_type})`);
    const [una] = await motores.imagenes({ ...op, ajustes: c.ajustes, dirCorrida: path.join(op.dirCorrida, String(i + 1)) });
    if (!una) throw new Error(`${c.nombre} no dejó su imagen.`);
    salidas.push(una);
  }
  return salidas;
}

/** Lo que se le hace a la imagen que dejó el modelo: pegar la zona cambiada en la original y escribirle el rótulo. */
async function retocarSalida(plan: PlanImagen, cruda: string, dirCorrida: string, n: number): Promise<string> {
  let salida = cruda;
  if (plan.zona) {
    salida = path.join(dirCorrida, `pegada-${n}.png`);
    await pegarZona(dirCorrida, cruda, salida);
  }
  if (plan.rotulo) {
    const conTexto = path.join(dirCorrida, `rotulo-${n}.png`);
    const [ancho, alto] = await medidasDeImagen(salida);
    await rotular(salida, { ancho, alto }, plan.rotulo.texto, plan.rotulo.lugar, conTexto);
    salida = conTexto;
  }
  return salida;
}

export async function generarParaArtcraft(ctx: ContextoArtcraft, trabajo: string, payload: unknown, motores: Motores = { imagenes: generarImagenes, plano: generarPlano }): Promise<{ medios: string[]; lote?: string }> {
  const plan = Plan.parse((payload as { plan?: unknown } | null)?.plan);
  const dirCorrida = path.join(dirMotor(), "corridas", `${new Date().toISOString().replace(/[:.]/g, "-")}-${trabajo}`);
  if (plan.clase === "audio") return audioParaArtcraft(ctx, plan, trabajo, dirCorrida, motores);
  if (plan.clase === "image" && plan.agrandar) return agrandarParaEstudio(ctx, plan, trabajo, dirCorrida, motores.agrandar ?? agrandarFoto);
  const referencias = plan.clase === "image" ? await Promise.all(plan.referencias.map(rutaDe)) : [];
  const inicio = plan.clase === "video" && plan.inicio ? await rutaDe(plan.inicio) : undefined;
  const semilla = randomInt(2_147_483_647);
  const zona = plan.clase === "image" ? plan.zona : undefined;
  let ajustes = ajustesDelPlan(plan, { referencias, inicio }, semilla);
  if (zona && plan.clase === "image") {
    await fs.mkdir(dirCorrida, { recursive: true });
    const preparada = await prepararZona(referencias[0]!, dirCorrida, "mascara" in zona ? await rutaDe(zona.mascara) : zona.forma);
    ajustes = ajustesZona(preparada, plan.prompt, plan.cantidad, semilla);
  }
  ctx.log(`ArtCraft: ${motorDelPlan(plan)} (${ajustes.model_type}, ${ajustes.resolution}). Prompt: ${plan.prompt}`);
  const op = { instalacion: instalacionWan2gp(), ajustes, dirCorrida, signal: ctx.signal, log: ctx.log, alAvanzar: ctx.alAvanzar };
  const comparar = plan.clase === "image" && plan.comparar ? ajustesComparar(plan, semilla) : [];
  let salidas: string[];
  if (comparar.length) salidas = await generarComparadas(ctx, op, comparar, motores);
  else salidas = plan.clase === "video" ? [await motores.plano(op)] : await motores.imagenes(op);
  if (!salidas.length) throw new Error("Wan2GP terminó sin dejar el archivo.");
  const lote = salidas.length > 1 ? nuevoToken("lote") : undefined;
  const medios: string[] = [];
  for (const [i, cruda] of salidas.entries()) {
    const salida = plan.clase === "image" ? await retocarSalida(plan, cruda, dirCorrida, i + 1) : cruda;
    const m = await guardarMedio({ ruta: salida }, { origen: "generado", lote, prompt: plan.prompt, modelo: plan.modelo, motor: comparar[i]?.nombre ?? motorDelPlan(plan), trabajo });
    medios.push(m.token);
    // Ya está guardado: se quita la copia de la corrida (sólo si de verdad quedó dentro de ella).
    if (path.resolve(salida).startsWith(path.resolve(dirCorrida) + path.sep)) await fs.rm(salida, { force: true });
  }
  ctx.log(`ArtCraft: ${medios.length === 1 ? "listo el archivo" : `listos ${medios.length} archivos`} (${medios.join(", ")})`);
  return { medios, lote };
}

/** Lo que pide un trabajo «artcraft.fondo»: la imagen a la que hay que quitarle el fondo. */
const FondoNuevo = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("color"), color: z.string().regex(/^#[0-9a-fA-F]{6}$/) }),
  z.object({ tipo: z.literal("imagen"), imagen: z.string().regex(ES_TOKEN) }),
]);
/** Lo que se pone detrás en vez del fondo que tenía: un color liso u otra imagen de la biblioteca. */
export type FondoNuevo = z.infer<typeof FondoNuevo>;
export const PedidoFondo = z.object({ imagen: z.string().regex(ES_TOKEN), poner: FondoNuevo.optional() });

/** Pone el recorte (PNG transparente) sobre un color o sobre otra imagen, que cubre todo sin deformarse. */
export async function ponerFondo(recorte: string, medidas: { ancho: number; alto: number }, fondo: { color: string } | { ruta: string }, salida: string): Promise<void> {
  const { ancho, alto } = medidas;
  const entrada = "color" in fondo ? ["-f", "lavfi", "-i", `color=c=0x${fondo.color.slice(1)}:s=${ancho}x${alto}`] : ["-i", fondo.ruta];
  const filtro = `[0:v]scale=${ancho}:${alto}:force_original_aspect_ratio=increase,crop=${ancho}:${alto},format=rgb24[f];[f][1:v]overlay=format=rgb,format=rgb24`;
  await correr(FFMPEG, ["-v", "error", "-y", ...entrada, "-i", recorte, "-filter_complex", filtro, "-frames:v", "1", salida]);
}

/**
 * Quita el fondo de una imagen de ArtCraft (BiRefNet en CPU) y la guarda como archivo nuevo, PNG con
 * transparencia. La original se queda como estaba.
 */
export async function quitarFondoParaArtcraft(ctx: ContextoArtcraft, trabajo: string, payload: unknown, quitar: typeof quitarFondo = quitarFondo): Promise<{ medios: string[] }> {
  const { imagen, poner } = PedidoFondo.parse((payload as { fondo?: unknown } | null)?.fondo);
  const original = await leerMedio(imagen);
  if (!original || original.clase !== "image") throw new Error("Ya no está la imagen. Vuelve a pedirlo desde ArtCraft.");
  const dirCorrida = path.join(dirMotor(), "corridas", `${new Date().toISOString().replace(/[:.]/g, "-")}-${trabajo}`);
  await fs.mkdir(dirCorrida, { recursive: true });
  const recorte = path.join(dirCorrida, "sin-fondo.png");
  try {
    const info = await quitar(rutaArchivo(original), recorte, { log: ctx.log, signal: ctx.signal });
    if (info.cubre < 0.002) throw new Error("No encontré nada delante del fondo en esa imagen.");
    let salida = recorte;
    if (poner) {
      salida = path.join(dirCorrida, "otro-fondo.png");
      await ponerFondo(recorte, info, poner.tipo === "color" ? { color: poner.color } : { ruta: await rutaDe(poner.imagen) }, salida);
    }
    const que = poner ? "otro fondo" : "sin fondo";
    const nombre = original.nombre ? `${original.nombre.replace(/\.[a-z0-9]{2,4}$/i, "")} (${que})` : poner ? "Otro fondo" : "Sin fondo";
    const m = await guardarMedio({ ruta: salida }, { origen: "generado", nombre: nombre.slice(0, 200), prompt: original.prompt, motor: "BiRefNet", trabajo });
    ctx.log(`ArtCraft: fondo ${poner ? "cambiado" : "quitado"} (${m.token}, queda el ${Math.round(info.cubre * 100)} % de la imagen)`);
    return { medios: [m.token] };
  } finally {
    await fs.rm(dirCorrida, { recursive: true, force: true });
  }
}
