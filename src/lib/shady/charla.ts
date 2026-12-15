/**
 * Lo que la charla de ShadyAI hace con los mensajes, sin red ni React: separar el razonamiento que algunos
 * modelos escriben entre <think>…</think>, recortar la charla para que quepa y el texto de la espera.
 */
import { motorElegido } from "./texto";

/** Caracteres de charla que se mandan como mucho (~6.000 palabras): cabe en la IA local y en Nemotron. */
export const TOPE_CHARLA = 24_000;
const MAX_MENSAJES = 40;

export interface PartesRespuesta {
  /** Lo que el modelo pensó antes de responder, o null si no lo escribió. */
  pensamiento: string | null;
  respuesta: string;
  /** Empezó a pensar y nunca cerró: se cortó antes de responder. */
  incompleta: boolean;
}

/**
 * Separa el razonamiento de la respuesta. Algunos modelos (variantes «razonadoras» de Qwen) lo escriben
 * dentro del texto; otros sólo cierran la etiqueta (el inicio lo pone la plantilla del modelo).
 */
export function separarPensamiento(texto: string): PartesRespuesta {
  const ini = texto.indexOf("<think>");
  const fin = texto.indexOf("</think>");
  if (ini === -1 && fin === -1) return { pensamiento: null, respuesta: texto.trim(), incompleta: false };
  if (fin === -1 || fin < ini) {
    return { pensamiento: texto.slice(ini + "<think>".length).trim() || null, respuesta: texto.slice(0, ini).trim(), incompleta: true };
  }
  const desde = ini === -1 ? 0 : ini + "<think>".length;
  const antes = ini === -1 ? "" : texto.slice(0, ini);
  return {
    pensamiento: texto.slice(desde, fin).trim() || null,
    respuesta: `${antes}${texto.slice(fin + "</think>".length)}`.trim(),
    incompleta: false,
  };
}

/**
 * Deja los últimos mensajes que caben en `tope` caracteres (el último siempre queda). De las respuestas
 * sólo va lo que se respondió: el razonamiento no vuelve al modelo.
 */
export function recortarCharla<M extends { rol: "persona" | "ia"; texto: string }>(mensajes: M[], tope = TOPE_CHARLA): { mensajes: M[]; olvidados: number } {
  const limpios = mensajes.slice(-MAX_MENSAJES).map((m) => (m.rol === "ia" ? { ...m, texto: separarPensamiento(m.texto).respuesta } : m));
  let desde = limpios.length - 1;
  let total = limpios[desde]?.texto.length ?? 0;
  for (let largo = limpios[desde - 1]?.texto.length; largo !== undefined && total + largo <= tope; largo = limpios[desde - 1]?.texto.length) {
    desde--;
    total += largo;
  }
  const quedan = limpios.slice(Math.max(desde, 0));
  return { mensajes: quedan, olvidados: mensajes.length - quedan.length };
}

/** El modelo elegido corre en esta computadora (tarda más la primera vez: hay que cargarlo). */
export function esMotorLocal(motor: string, hayNube: boolean): boolean {
  return !/^(nemotron|claude:|chatgpt:)/.test(motorElegido(motor, hayNube));
}

/** Lo que dice la burbuja mientras espera la respuesta, con los segundos que van. */
export function textoEspera(segundos: number, local: boolean): string {
  const base = `Pensando… ${segundos} s`;
  if (local && segundos >= 15) return `${base}. La primera vez tarda más: está cargando la IA de esta computadora.`;
  if (segundos >= 45) return `${base}. Sigue trabajando; las respuestas largas tardan.`;
  return base;
}
