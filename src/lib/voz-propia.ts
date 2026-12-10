/**
 * «Mi voz»: aprender la voz de quien la graba o sube (audio o video) para decir cualquier guion con ella.
 * VoxCPM2 clona con una muestra limpia de 6–20 s y su transcripción exacta (py/voz_voxcpm.py, modo «decir»):
 * aquí se limpia el audio, se transcribe con whisper y se elige el tramo de habla más largo y continuo.
 */
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { ffmpeg, probar } from "./media";
import { limpiarVoz } from "./voz-limpia";
import { transcribir } from "./voz";
import { LICENCIA_VOXCPM, dirVoces, idDeVoz, type VozGuardada } from "./voces";
import type { Registro } from "./proceso";
import { memoriaActiva } from "./memoria-disco";

export const TEXTO_CONSENTIMIENTO_VOZ =
  "Es mi voz, o tengo el permiso por escrito de la persona que habla para crear una copia de su voz y usarla en videos.";

export const MUESTRA_MIN_S = 6;
export const MUESTRA_MAX_S = 20;
/** De audios largos sólo se mira el principio: la muestra no necesita más y whisper tarda. */
const ANALIZAR_S = 300;
const EXTENSIONES = new Set([".wav", ".mp3", ".m4a", ".aac", ".ogg", ".opus", ".flac", ".webm", ".mp4", ".mov", ".mkv", ".m4v"]);
export const MAX_SUBIDA_BYTES = 500 * 1024 ** 2;

export const extensionValida = (nombre: string) => EXTENSIONES.has(path.extname(nombre).toLowerCase());
export const dirPropias = () => path.join(dirVoces(), "_propias");

export interface PalabraHablada { text: string; start: number; end: number; p?: number }
export interface Tramo { desde: number; hasta: number; texto: string }

const PAUSA_S = 0.45;
const CONFIANZA_MIN = 0.6;

/**
 * El tramo con más habla continua de hasta `max` s (función pura). Se parte en frases por pausas y finales de
 * oración; las frases que whisper dudó se saltan. Devuelve null si no hay `min` s seguidos.
 */
export function elegirTramo(palabras: readonly PalabraHablada[], max = MUESTRA_MAX_S, min = MUESTRA_MIN_S): Tramo | null {
  const frases: PalabraHablada[][] = [];
  let actual: PalabraHablada[] = [];
  for (const w of palabras) {
    if (!w.text.trim()) continue;
    const previa = actual[actual.length - 1];
    if (previa && (w.start - previa.end >= PAUSA_S || /[.!?…]$/.test(previa.text.trim()))) {
      frases.push(actual);
      actual = [];
    }
    actual.push(w);
  }
  if (actual.length) frases.push(actual);
  const buenas = frases.filter((f) => f.reduce((a, w) => a + (w.p ?? 1), 0) / f.length >= CONFIANZA_MIN);

  let mejor: { i: number; j: number; dur: number } | null = null;
  for (let i = 0; i < buenas.length; i++) {
    const ini = buenas[i]![0]!.start;
    for (let j = i; j < buenas.length; j++) {
      // Sólo frases pegadas: una pausa larga entre dos frases es otro momento de la grabación.
      if (j > i && buenas[j]![0]!.start - buenas[j - 1]!.at(-1)!.end > 1.2) break;
      const dur = buenas[j]!.at(-1)!.end - ini;
      if (dur > max) break;
      if (!mejor || dur > mejor.dur + 0.05) mejor = { i, j, dur };
    }
  }
  if (!mejor || mejor.dur < min) return null;
  const palabrasElegidas = buenas.slice(mejor.i, mejor.j + 1).flat();
  return {
    desde: Math.max(0, palabrasElegidas[0]!.start - 0.12),
    hasta: palabrasElegidas.at(-1)!.end + 0.18,
    texto: palabrasElegidas.map((w) => w.text.trim()).join(" ").replace(/\s+([,.;:!?…])/g, "$1"),
  };
}

/** Carpeta donde queda lo subido mientras se prepara (se borra al terminar). */
export async function nuevaCarpetaPropia(): Promise<{ id: string; dir: string }> {
  const id = randomBytes(6).toString("hex");
  const dir = path.join(dirPropias(), id);
  await fs.mkdir(dir, { recursive: true });
  return { id, dir };
}

/**
 * Limpia el audio, saca el mejor tramo y guarda la voz en la biblioteca. `entrada` es el archivo subido
 * (o la grabación del navegador). Borra el original al terminar: sólo se conserva la muestra de 6–20 s.
 */
export async function aprenderVozPropia(
  o: { carpeta: string; nombre: string; idioma: string; consentimiento: { texto: string; fecha: string }; log: Registro; signal?: AbortSignal },
): Promise<VozGuardada> {
  const dirTrabajo = path.join(dirPropias(), o.carpeta);
  const entrada = (await fs.readdir(dirTrabajo)).find((f) => f.startsWith("entrada."));
  if (!entrada) throw new Error("No encuentro la grabación: súbela o grábala otra vez.");
  const limpio = path.join(dirTrabajo, "limpio.wav");
  o.log("Limpiando el audio (ruido de fondo y volumen)…");
  await limpiarVoz(path.join(dirTrabajo, entrada), limpio, o.log, { desde: 0, dur: ANALIZAR_S });
  const info = await probar(limpio);
  if (info.duracion < MUESTRA_MIN_S) throw new Error(`La grabación dura ${info.duracion.toFixed(1)} s: se necesitan al menos ${MUESTRA_MIN_S} s hablando seguido.`);

  o.log("Escuchando lo que dices para elegir el mejor tramo…");
  const palabras = await transcribir(limpio, o.idioma, o.log, { signal: o.signal, glosario: memoriaActiva()?.memoria.palabras?.join(", ") });
  const tramo = elegirTramo(palabras);
  if (!tramo) throw new Error(`No encontré ${MUESTRA_MIN_S} s seguidos de voz clara. Graba en un lugar silencioso, hablando normal y sin música de fondo.`);

  const id = idDeVoz(o.nombre);
  const destino = path.join(dirVoces(), id);
  await fs.mkdir(destino, { recursive: true });
  o.log(`Muestra elegida: ${(tramo.hasta - tramo.desde).toFixed(1)} s («${tramo.texto.slice(0, 60)}…»)`);
  await ffmpeg(["-ss", tramo.desde.toFixed(3), "-t", (tramo.hasta - tramo.desde).toFixed(3), "-i", limpio, "-ac", "1", "-ar", "48000", "-c:a", "pcm_s16le", path.join(destino, "referencia.wav")], o.log);

  const voz: VozGuardada = {
    id, nombre: o.nombre.trim(), descripcion: "Tu voz, aprendida de una grabación", texto: tramo.texto,
    creada: new Date().toISOString(), licencia: `${LICENCIA_VOXCPM}; voz propia con permiso de quien habla`,
    origen: "propia", consentimiento: o.consentimiento,
  };
  await fs.writeFile(path.join(destino, "voz.json"), JSON.stringify(voz, null, 2));
  await fs.rm(dirTrabajo, { recursive: true, force: true });
  return voz;
}
