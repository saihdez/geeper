/**
 * Lo que hace el worker con un pedido de ArtCraft: correr el modelo local con Wan2GP (toma su turno de la
 * tarjeta como todo lo demás) y guardar lo que salió como archivos del motor, que es de donde ArtCraft los
 * lee. Del registro de la corrida quedan los ajustes y la salida de Wan2GP; las imágenes y el video no se
 * guardan dos veces.
 */
import { randomInt } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { Contexto } from "../pasos";
import { correr } from "../proceso";
import { FFMPEG } from "../rutas";
import { sintetizar } from "../voz";
import { generarAudio, generarImagenes, generarPlano, instalacionWan2gp, type Avance } from "../wan2gp";
import { ajustesDelPlan, motorDelPlan, Plan, VOZ_KOKORO } from "./catalogo";
import { dirMotor, guardarMedio, leerMedio, nuevoToken, rutaArchivo } from "./medios";

export interface ContextoArtcraft extends Contexto {
  signal?: AbortSignal;
  alAvanzar?: (a: Avance) => void;
}

/** Para las pruebas: generar sin Wan2GP ni Kokoro. */
export interface Motores {
  imagenes: typeof generarImagenes;
  plano: typeof generarPlano;
  audio?: typeof generarAudio;
  voz?: typeof sintetizar;
}

/** Música (ACE-Step por Wan2GP) o voz (Kokoro), en un WAV de la corrida. */
async function generarSonido(ctx: ContextoArtcraft, plan: Extract<Plan, { clase: "audio" }>, dirCorrida: string, motores: Motores): Promise<string> {
  await fs.mkdir(dirCorrida, { recursive: true });
  const wav = path.join(dirCorrida, plan.modo === "voz" ? "voz.wav" : "musica.wav");
  if (plan.modo === "voz") {
    ctx.log(`ArtCraft: Kokoro (${VOZ_KOKORO}, velocidad ${plan.velocidad ?? 1}). Texto: ${plan.prompt}`);
    await (motores.voz ?? sintetizar)(plan.prompt, VOZ_KOKORO, plan.velocidad ?? 1, wav, ctx.log);
    return wav;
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

export async function generarParaArtcraft(ctx: ContextoArtcraft, trabajo: string, payload: unknown, motores: Motores = { imagenes: generarImagenes, plano: generarPlano }): Promise<{ medios: string[]; lote?: string }> {
  const plan = Plan.parse((payload as { plan?: unknown } | null)?.plan);
  const dirCorrida = path.join(dirMotor(), "corridas", `${new Date().toISOString().replace(/[:.]/g, "-")}-${trabajo}`);
  if (plan.clase === "audio") {
    const wav = await generarSonido(ctx, plan, dirCorrida, motores);
    const m = await guardarMedio({ ruta: wav }, { origen: "generado", prompt: plan.prompt, modelo: plan.modelo, motor: motorDelPlan(plan), trabajo });
    await fs.rm(wav, { force: true });
    ctx.log(`ArtCraft: listo el audio (${m.token})`);
    return { medios: [m.token] };
  }
  const referencias = plan.clase === "image" ? await Promise.all(plan.referencias.map(rutaDe)) : [];
  const inicio = plan.clase === "video" && plan.inicio ? await rutaDe(plan.inicio) : undefined;
  const ajustes = ajustesDelPlan(plan, { referencias, inicio }, randomInt(2_147_483_647));
  ctx.log(`ArtCraft: ${motorDelPlan(plan)} (${ajustes.model_type}, ${ajustes.resolution}). Prompt: ${plan.prompt}`);
  const op = { instalacion: instalacionWan2gp(), ajustes, dirCorrida, signal: ctx.signal, log: ctx.log, alAvanzar: ctx.alAvanzar };
  const salidas = plan.clase === "video" ? [await motores.plano(op)] : await motores.imagenes(op);
  if (!salidas.length) throw new Error("Wan2GP terminó sin dejar el archivo.");
  const lote = salidas.length > 1 ? nuevoToken("lote") : undefined;
  const medios: string[] = [];
  for (const salida of salidas) {
    const m = await guardarMedio({ ruta: salida }, { origen: "generado", lote, prompt: plan.prompt, modelo: plan.modelo, motor: motorDelPlan(plan), trabajo });
    medios.push(m.token);
    // Ya está guardado: se quita la copia de la corrida (sólo si de verdad quedó dentro de ella).
    if (path.resolve(salida).startsWith(path.resolve(dirCorrida) + path.sep)) await fs.rm(salida, { force: true });
  }
  ctx.log(`ArtCraft: ${medios.length === 1 ? "listo el archivo" : `listos ${medios.length} archivos`} (${medios.join(", ")})`);
  return { medios, lote };
}
