import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { oirRapido } from "./oido-rapido";
import { correr } from "./proceso";
import { FFMPEG } from "./rutas";
import { rutaModeloWhisper, transcribirWhisper, whisperDirectoDisponible, type PalabraOidaP } from "./whisper";

/**
 * Dictado por voz para los chats: whisper.cpp en el procesador (no usa la tarjeta, así que no pasa por la
 * cola ni por el candado de la GPU). Usa el modelo `small` si está (rápido para frases cortas) y si no el
 * `medium` que ya usan los subtítulos.
 */

/** Hasta ~3 minutos de voz en WebM/Opus caben de sobra. */
export const MAX_DICTADO_BYTES = 12 * 1024 * 1024;
export const IDIOMAS_DICTADO = ["es", "en", "pt", "fr", "it", "auto"] as const;

export function modeloDictado(hay: (ruta: string) => boolean = existsSync): string | null {
  for (const m of ["small", "medium"]) if (hay(rutaModeloWhisper(m))) return m;
  return null;
}

/** Junta las palabras de whisper en una frase (la puntuación ya viene pegada a su palabra). */
export function unirPalabras(palabras: Pick<PalabraOidaP, "text">[]): string {
  const t = palabras
    .map((p) => p.text.trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\s+([,.;:!?…)\]»])/g, "$1")
    .replace(/([¿¡(«[])\s+/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : "";
}

/** Lo que whisper «oye» en el silencio o el ruido; no es un pedido. */
export function esRuidoDeWhisper(t: string): boolean {
  const s = t.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, "").trim();
  if (!s) return true;
  return /^(gracias( por ver( el video)?)?|subtítulos? (realizados? )?por.*|música|aplausos|risas|thank you|thanks for watching|you)$/.test(s);
}

let fila: Promise<unknown> = Promise.resolve();

/** Transcribe una grabación corta. Una a la vez, para no ahogar el procesador. */
export async function dictar(
  audio: Uint8Array,
  o: { extension?: string; idioma?: (typeof IDIOMAS_DICTADO)[number]; glosario?: string; signal?: AbortSignal } = {},
): Promise<string> {
  const modelo = modeloDictado();
  if (!modelo || !(await whisperDirectoDisponible(modelo))) {
    throw new Error("El dictado todavía no está listo en esta computadora: se prepara la primera vez que Geeper pone subtítulos a un video.");
  }
  const turno = fila.then(async () => {
    o.signal?.throwIfAborted();
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-dictado-"));
    try {
      const ext = /^\.[a-z0-9]{2,5}$/.test(o.extension ?? "") ? o.extension : ".webm";
      const archivo = path.join(tmp, `voz${ext}`);
      await fs.writeFile(archivo, audio);
      const wav = path.join(tmp, "voz-16k.wav");
      await correr(FFMPEG, ["-hide_banner", "-nostdin", "-loglevel", "error", "-y", "-i", archivo, "-vn", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wav], { signal: o.signal });
      const rapido = await oirRapido(wav, { modelo, idioma: o.idioma ?? "es", glosario: o.glosario, signal: o.signal });
      if (rapido !== null) return unirPalabras([{ text: rapido }]);
      const palabras = await transcribirWhisper(archivo, { modelo, idioma: o.idioma ?? "es", glosario: o.glosario, signal: o.signal });
      return unirPalabras(palabras);
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });
  fila = turno.catch(() => undefined);
  const texto = await turno;
  if (esRuidoDeWhisper(texto)) throw new Error("No te escuché. Acércate al micrófono y vuelve a intentarlo.");
  return texto;
}
