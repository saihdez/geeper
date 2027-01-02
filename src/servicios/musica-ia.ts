/**
 * Música a la medida del video con ACE-Step 1.5 Turbo (MIT, ace-step/ACE-Step-1.5) dentro de Wan2GP, que
 * Geeper ya instala para animar escenas: instrumental, del ánimo elegido y del largo del video. Es lo local
 * del «Audio Studio» de Open-Generative-AI, que allí pasa por una nube de pago (HEREDADO.md).
 *
 * - Sin letra (`[Instrumental]`): la voz del video ya habla encima. El estilo va en `alt_prompt`, en inglés.
 * - ACE-Step termina con un desvanecido antes de lo pedido (Turbo: entre el 67 y el 97 % de la duración,
 *   según la ayuda de Wan2GP): se pide un tercio más y se recorta al largo del video con un fundido.
 * - Sale masterizada fuerte (~−10 LUFS): entra con el volumen que ya tenía la música (0,15 si no había) y
 *   la mezcla de Geeper la baja bajo la voz.
 */
import { randomInt } from "node:crypto";
import path from "node:path";
import { z } from "zod";
import { ANIMOS } from "@/lib/animos-musica";
import { ponerArchivoDeMusica } from "@/lib/audio-libre";
import type { Proyecto } from "@/lib/esquema";
import { duracionEscenas } from "@/lib/linea";
import type { Contexto } from "@/lib/pasos";
import { correr } from "@/lib/proceso";
import { FFMPEG } from "@/lib/rutas";
import { preguntarLlm } from "./traducir";
import { generarAudio, instalacionWan2gp, probarWan2gp, type AjustesWan2gp, type Avance } from "@/lib/wan2gp";

/** ACE-Step 1.5 Turbo 2B sin la etapa del LM de 5 Hz: el camino más liviano (8 pasos). */
export const MODELO_MUSICA = "ace_step_v1_5";
export const LICENCIA_MUSICA_IA = "MIT (ACE-Step 1.5, github.com/ace-step/ACE-Step-1.5); creada con WanGP";
/** Lo más largo que se pide de una vez; un video más largo repite la canción, como las de la biblioteca. */
export const MAX_SEGUNDOS_MUSICA = 240;
const MIN_SEGUNDOS_MUSICA = 15;
/** Tarjeta final y margen: la música no se corta antes de que termine el video. */
const COLA_SEGUNDOS = 4;
const FUNDIDO_FINAL = 2;

/** El sonido de cada ánimo de la biblioteca (mismas claves), en inglés para el modelo. */
export const ESTILOS_MUSICA: Record<string, string> = {
  upbeat: "upbeat pop, bright acoustic guitar, hand claps, light drums, happy and energetic",
  calm: "calm ambient, soft piano, warm pads, gentle and peaceful, slow tempo",
  lofi: "lofi hip hop, mellow electric piano, vinyl crackle, soft boom bap drums, relaxed",
  cinematic: "epic cinematic orchestra, soaring strings, brass, big taiko drums, heroic and building",
  dramatic: "dark suspenseful cinematic score, low strings, pulsing synth bass, tense and mysterious",
  corporate: "modern corporate background music, clean electric guitar, soft synths, light percussion, optimistic",
  playful: "playful quirky music, pizzicato strings, ukulele, glockenspiel, whistled melody, fun",
  romantic: "romantic ballad, gentle piano, soft strings, warm acoustic guitar, tender",
};

export const PedidoMusica = z.object({
  animo: z.string().refine((a) => a in ESTILOS_MUSICA, "Ese ánimo no existe."),
  /** En palabras de la persona («con guitarra flamenca»): Gemma la pasa al inglés y se suma al estilo. */
  descripcion: z.string().trim().max(300).optional(),
  semilla: z.number().int().min(0).max(2_147_483_647).optional(),
});
export type PedidoMusica = z.infer<typeof PedidoMusica>;

/** Cuánto debe durar la música: lo que duran las escenas más la tarjeta final. */
export function segundosDeMusica(p: Proyecto): number {
  return Math.ceil(duracionEscenas(p) + COLA_SEGUNDOS);
}

/** Cuánto pedirle a ACE-Step para que el desvanecido caiga después del largo del video. */
export function segundosAPedir(segundosVideo: number): number {
  return Math.min(MAX_SEGUNDOS_MUSICA, Math.max(MIN_SEGUNDOS_MUSICA, Math.ceil(segundosVideo * 4 / 3)));
}

export function ajustesMusica(o: { estilo: string; segundosVideo: number; semilla: number }): AjustesWan2gp {
  return {
    model_type: MODELO_MUSICA,
    prompt: "[Instrumental]",
    alt_prompt: `instrumental, no vocals, ${o.estilo}`,
    duration_seconds: segundosAPedir(o.segundosVideo),
    seed: o.semilla,
  };
}

/** Lo que se pidió en palabras de la persona, en inglés y en pocas palabras, para sumarlo al estilo. */
export async function estiloEnIngles(descripcion: string, ctx: Contexto & { signal?: AbortSignal }): Promise<string> {
  const prompt = [
    "Rewrite this Spanish description of background music as a short English list of musical traits for a text-to-music model:",
    "genre, instruments, mood, tempo. Instrumental only: never mention vocals or lyrics. At most 20 words.",
    `Description: ${descripcion}`,
    'Answer only JSON: {"estilo": "…"}',
  ].join("\n");
  const salida = await preguntarLlm(prompt, "Entender la música", ctx);
  try {
    const e = (JSON.parse(salida.match(/\{[\s\S]*\}/)?.[0] ?? "{}") as { estilo?: unknown }).estilo;
    if (typeof e === "string" && e.trim()) return e.trim().replace(/\s+/g, " ").slice(0, 200);
  } catch {
    /* abajo */
  }
  throw new Error("La IA no pudo entender cómo quieres la música: prueba con otras palabras.");
}

export interface ContextoMusica extends Contexto {
  signal?: AbortSignal;
  alAvanzar?: (a: Avance) => void;
}

/** Recorta al largo del video con un fundido al final y lo deja en WAV de 48 kHz estéreo. */
export function argsRecorte(entrada: string, salida: string, segundos: number): string[] {
  const fundido = Math.max(0, segundos - FUNDIDO_FINAL);
  return ["-v", "error", "-y", "-i", entrada, "-t", String(segundos), "-af", `afade=t=out:st=${fundido}:d=${FUNDIDO_FINAL}`, "-ar", "48000", "-ac", "2", salida];
}

/**
 * Crea la música (usa toda la GPU) y la pone en el proyecto en lugar de la que hubiera. No guarda: devuelve
 * el proyecto nuevo y cómo se describió, para el nombre de la versión.
 */
export async function crearMusica(ctx: ContextoMusica, p: Proyecto, pedido: PedidoMusica): Promise<{ p: Proyecto; nombre: string }> {
  const animo = ANIMOS[pedido.animo] ?? pedido.animo;
  let estilo = ESTILOS_MUSICA[pedido.animo]!;
  if (pedido.descripcion) estilo = `${await estiloEnIngles(pedido.descripcion, ctx)}, ${estilo}`;
  const semilla = pedido.semilla ?? randomInt(2_147_483_647);
  const segundos = segundosDeMusica(p);
  const ajustes = ajustesMusica({ estilo, segundosVideo: segundos, semilla });
  ctx.log(`Música: ${MODELO_MUSICA}, ${ajustes.duration_seconds} s pedidos para ${segundos} s de video. Estilo: ${ajustes.alt_prompt}`);
  const dirCorrida = path.join(ctx.dir, "wan2gp", `musica-${new Date().toISOString().replace(/[:.]/g, "-")}`);
  const cruda = await generarAudio({ instalacion: instalacionWan2gp(), ajustes, dirCorrida, signal: ctx.signal, log: ctx.log, alAvanzar: ctx.alAvanzar });
  const lista = path.join(dirCorrida, "musica.wav");
  await correr(FFMPEG, argsRecorte(cruda, lista, segundos));
  const nombre = pedido.descripcion ? `${animo}: ${pedido.descripcion}` : `${animo}, creada para este video`;
  const nuevo = await ponerArchivoDeMusica(ctx.dir, p, {
    origen: lista,
    ruta: `assets/musica-ia-${semilla}.wav`,
    licencia: LICENCIA_MUSICA_IA,
    regenerar: { musicaIa: true, titulo: nombre, modelo: MODELO_MUSICA, animo: pedido.animo, descripcion: pedido.descripcion ?? null, estilo: ajustes.alt_prompt, segundos: ajustes.duration_seconds, semilla },
    segundos,
  });
  return { p: nuevo, nombre };
}

/** La canción creada con IA que suena en el proyecto, si la hay. */
export function musicaIaActual(p: Proyecto): { nombre: string; animo: string } | null {
  const r = p.assets.musica?.regenerar;
  if (r?.musicaIa !== true) return null;
  return { nombre: String(r.titulo ?? "Creada para este video"), animo: String(r.animo ?? "") };
}

/** Valida los ajustes con `wgp.py --dry-run` (sin GPU ni descargas). */
export async function probarMusica(dirCorrida: string, segundosVideo = 30) {
  return probarWan2gp(instalacionWan2gp(), ajustesMusica({ estilo: ESTILOS_MUSICA.calm!, segundosVideo, semilla: 1 }), dirCorrida);
}
