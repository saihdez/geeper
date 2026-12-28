/**
 * Lo que se entiende de un pedido al asistente de un programa antes de llamar a la IA (funciones puras): órdenes que son
 * una sola tecla, algo para recordar en ese programa, y si la persona quiere que se lo hagan o que le enseñen.
 * Sólo frases enteras y sin dudas; cualquier otra cosa va a la IA. Ideas de Freefall y Opensky (MIT).
 */
import type { Accion } from "./pantalla-control";

const limpio = (t: string) =>
  t.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[¿?¡!.,;:]+/g, " ").replace(/\s+/g, " ").trim()
    .replace(/^(?:por favor|please) | (?:por favor|please)$/g, "");

export type OrdenDirecta = Pick<Accion, "accion" | "teclas" | "direccion" | "veces">;

const DIRECTAS: [RegExp, OrdenDirecta][] = [
  [/^(?:deshaz|deshacer|undo)(?: (?:eso|esto|lo ultimo|el ultimo cambio|that))?$/, { accion: "tecla", teclas: "ctrl+z" }],
  [/^(?:guarda|guardar|guardalo|save)(?: (?:esto|el documento|el archivo|el proyecto|it|the file))?$/, { accion: "tecla", teclas: "ctrl+s" }],
  [/^(?:selecciona|seleccionar) todo$|^select all$/, { accion: "tecla", teclas: "ctrl+a" }],
  [/^cierra (?:el|este) menu$|^close the menu$/, { accion: "tecla", teclas: "escape" }],
  [/^(?:baja la pagina|desplazate (?:hacia )?abajo|scroll down)$/, { accion: "desplazar", direccion: "abajo", veces: 5 }],
  [/^(?:sube la pagina|desplazate (?:hacia )?arriba|scroll up)$/, { accion: "desplazar", direccion: "arriba", veces: 5 }],
];

/** Una orden que se hace al instante, sin IA; «otra vez» también vale justo después de una. */
export function ordenDirecta(texto: string): OrdenDirecta | "repetir" | null {
  const t = limpio(texto);
  if (/^(?:otra vez|de nuevo|una vez mas|again)$/.test(t)) return "repetir";
  return DIRECTAS.find(([r]) => r.test(t))?.[1] ?? null;
}

/** «Recuerda que la letra es Inter» → «la letra es Inter». Si además pide hacer algo ahora, va a la IA. */
export function notaDe(texto: string): string | null {
  const m = /^\s*(?:recuerda(?: que|:)|de ahora en adelante,?|a partir de ahora,?|remember(?: that|:)|from now on,?)\s+(.+?)[.\s]*$/i.exec(texto);
  return m && !/\b(?:y|and) (?:ahora|luego|despues|después|now|then)\b/i.test(m[1]!) ? m[1]! : null;
}

export type Modo = "hacer" | "ensenar";
const ENSENAR = /^(?:(?:me )?(?:ensena|ensename|muestrame|guiame|explicame|indicame|senalame)\b|(?:y )?(?:como|donde|en que parte)\b|(?:show|teach|guide) me\b|(?:how|where)\b)/;
const PIDE_ENSENAR = /\b(?:me ensenas|me muestras|ensename|no lo hagas tu|sin tocar nada)\b/;
const SIGUE = /^(?:ya|listo|hecho|ok|vale|siguiente|sigue|continua|y (?:ahora|luego|despues)|que sigue|no (?:lo|la) (?:veo|encuentro)|no me sale|done|next|what next)\b/;

/** Si pide aprender («¿dónde está…?», «enséñame…») o que se haga. Una respuesta corta («listo», «no lo veo») sigue como venía. */
export function modoDe(texto: string, antes: Modo): Modo {
  const t = limpio(texto);
  if (ENSENAR.test(t) || PIDE_ENSENAR.test(t)) return "ensenar";
  return antes === "ensenar" && SIGUE.test(t) && t.length <= 60 ? "ensenar" : "hacer";
}
