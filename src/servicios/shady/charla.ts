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

/** Lo que entra de un archivo adjunto en la charla, y de un mensaje entero (con su archivo). */
export const TOPE_ADJUNTO = 8000;
export const TOPE_MENSAJE = 12_000;
/** Archivos de texto o código que se pueden adjuntar (nada binario). */
export const ACEPTA_ADJUNTO = ".txt,.md,.csv,.tsv,.json,.log,.yaml,.yml,.toml,.xml,.html,.css,.js,.jsx,.ts,.tsx,.py,.sh,.sql,.srt,.vtt";

export interface AdjuntoCharla {
  nombre: string;
  contenido: string;
  cortado: boolean;
}

/** Prepara un archivo leído para la charla: lo corta en `TOPE_ADJUNTO` letras. null si no es texto o está vacío. */
export function prepararAdjunto(nombre: string, texto: string): AdjuntoCharla | null {
  if (texto.includes("\u0000") || !texto.trim()) return null;
  return { nombre, contenido: texto.slice(0, TOPE_ADJUNTO), cortado: texto.length > TOPE_ADJUNTO };
}

/** El mensaje que recibe el modelo: el archivo primero, entre marcas, y después lo que escribió la persona. */
export function mensajeConAdjunto(texto: string, adjunto: AdjuntoCharla | null): string {
  if (!adjunto) return texto;
  const cabeza = `Archivo adjunto «${adjunto.nombre}»${adjunto.cortado ? " (recortado por tamaño)" : ""}:`;
  return `${cabeza}\n<<<\n${adjunto.contenido}\n>>>\n\n${texto.trim() || "Analiza el archivo adjunto."}`;
}

/** Aviso si el mensaje, él solo, no entra en el modelo (null si entra). No se manda ni se gasta el turno. */
export function avisoMensajeLargo(mensaje: string): string | null {
  if (mensaje.length <= TOPE_MENSAJE) return null;
  return `Ese mensaje tiene ${mensaje.length.toLocaleString("es")} letras y a ShadyAI le entran unas ${TOPE_MENSAJE.toLocaleString("es")} por turno. Pártelo en mensajes más cortos o adjunta sólo la parte importante.`;
}

const ERROR_CONTEXTO = /context|too long|exceed|maximum.*tokens|tokens.*maximum/i;
export const TEXTO_ERROR_CONTEXTO = "Lo que mandaste, con la charla de antes, es muy largo para lo que este modelo puede leer de una vez. Empieza una charla nueva o escribe algo más corto.";

/** Cambia un error crudo de «contexto excedido» por una frase que dice qué hacer. */
export function errorLegible(mensaje: string): string {
  return ERROR_CONTEXTO.test(mensaje) ? TEXTO_ERROR_CONTEXTO : mensaje;
}

/** Modelos que corren en esta computadora: la IA local, basalt, LM Studio, Magnitude y los sin censura. */
const LOCAL = /^(local$|basalt:|lms:|gguf:|magnitude:|ollama:|auto-sin-censura$)/;

/**
 * Si lo que escribes viaja por internet con este modelo. «Automático» viaja si hay algún modelo de internet
 * conectado (Nemotron, Claude o ChatGPT); si no, todo queda en esta PC.
 */
export function viajaPorRed(motor: string, conectados: { nube: boolean; claude?: boolean; codex?: boolean }): boolean {
  if (motor === "auto") return conectados.nube || !!conectados.claude || !!conectados.codex;
  return !LOCAL.test(motor);
}

/** Estimación usada por llama.cpp (2 caracteres/token). En una ventana pequeña
 * se reserva un cuarto para responder y 512 tokens para instrucciones y roles. */
export function presupuestoCharla(local: boolean, ventana?: number): number {
  if (!local) return TOPE_CHARLA;
  const tokens = ventana && Number.isSafeInteger(ventana) && ventana > 0 ? ventana : 4096;
  return Math.max(0, Math.min(TOPE_CHARLA, (tokens - Math.min(4096, Math.ceil(tokens / 4)) - 512) * 2));
}

/** Cuánto cabe en una conversación con este modelo: la ventana del catálogo o, si no la dice, la de su motor local. */
export function topeCharla(motor: string, estado: Parameters<typeof viajaPorRed>[1] & { modelos?: { id: string; contexto?: number }[] }): number {
  const ventana = estado.modelos?.find(m => m.id === motor)?.contexto
    ?? (motor.startsWith("basalt:") ? 64000 : /^(gguf|lms):/.test(motor) ? 32768 : undefined);
  return presupuestoCharla(!viajaPorRed(motor, estado), ventana);
}

/** El pedido actual tiene prioridad frente al material opcional del proyecto. */
export function espacioProyecto(tope: number, pedido: string, proyecto: string) {
  const disponible = Math.max(0, tope - pedido.length - 2);
  const texto = proyecto.slice(0, disponible);
  const prefijo = texto ? texto + "\n\n" : "";
  return { prefijo, restante: tope - prefijo.length, recortado: texto.length < proyecto.length };
}
