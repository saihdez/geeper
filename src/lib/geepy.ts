/**
 * Geepy: hablar con el asistente de Geeper. Aquí, lo que no necesita micrófono, voz ni red: qué se le pide al modelo
 * cuando la respuesta se va a oír, en qué trozos se lee, y si lo que dijo la persona fue un «sí» o un «no».
 */

/** Un trozo más largo tarda en sonar; uno más corto suena cortado. */
const MAX_TROZO = 240;
const MIN_TROZO = 30;

/** La respuesta en trozos que se leen seguidos: el primero suena mientras se prepara el que sigue. */
export function frasesParaLeer(texto: string): string[] {
  const trozos: string[] = [];
  for (const frase of texto.trim().split(/(?<=[.!?…])\s+(?=[\p{Lu}¿¡\d«"])/u)) {
    const ultimo = trozos.at(-1);
    if (ultimo && ultimo.length < MIN_TROZO) trozos[trozos.length - 1] = `${ultimo} ${frase}`;
    else if (frase) trozos.push(frase);
  }
  return trozos.flatMap((t) => t.length <= MAX_TROZO ? [t] : t.match(new RegExp(`.{1,${MAX_TROZO}}(?:\\s|$)|\\S{${MAX_TROZO}}`, "gsu"))!.map((x) => x.trim()));
}

const lista = (palabras: string) => new Set(palabras.split(" "));
const SI = lista("si sí claro dale hazlo hacelo adelante confirmo apruebo acepto yes yeah yep sure");
const NO = lista("no nada cancela cancelar cancélalo cancelalo déjalo dejalo cancel stop nope");
/** Acompañan a un «sí» o un «no», pero solas no deciden nada. */
const RELLENO = lista("ok okay okey bueno listo perfecto gracias por favor todavía todavia mejor ya go ahead do it please thanks not now");

/**
 * Un «sí» o un «no» a lo que Geepy propuso. Sólo si la frase entera lo es: «sí, pero con otra foto» es un pedido nuevo,
 * y un «bueno…» de quien está pensando no aprueba nada.
 */
export function respuestaHablada(dicho: string): "si" | "no" | null {
  const palabras = dicho.toLowerCase().replace(/[^\p{L}\s]/gu, " ").split(/\s+/).filter(Boolean);
  if (palabras.length > 5 || !palabras.every((p) => SI.has(p) || NO.has(p) || RELLENO.has(p))) return null;
  if (palabras.some((p) => NO.has(p) || p === "not")) return "no";
  return palabras.some((p) => SI.has(p)) ? "si" : null;
}

/** Whisper oye mal un «sí» suelto («Se iba», «Se…»): algo tan corto tras una pregunta no es un pedido nuevo, se vuelve a preguntar. */
export const respuestaDudosa = (dicho: string): boolean => dicho.replace(/[^\p{L}]/gu, "").length <= 5;

const CONSULTA = /\[\[\s*conectores\s*:\s*([\s\S]+?)\]\]/i;

/** Lo que se le suma al pedido cuando se dijo por voz. `conectores`: si se pueden consultar las cuentas de la persona. */
export function guiaGeepy({ conectores }: { conectores: boolean }): string {
  return [
    "(Te llamas Geepy y la persona te está hablando: tu respuesta se lee en voz alta. Contesta en su idioma, en una a tres frases cortas, como en una",
    "conversación; sin listas, tablas, código, enlaces ni emojis. Lo que oíste puede traer una palabra mal escrita: si cambia el sentido, pregunta.",
    conectores
      ? "Si para contestar hay que mirar su correo, su calendario, sus archivos en la nube o sus notas, no lo inventes: di en una frase que lo miras y termina con [[conectores: qué buscar, completo y con fechas]]. Así sólo se consulta: no se puede enviar, crear ni borrar nada en esas cuentas; si te lo pide, dilo.)"
      : "No puedes ver su correo, su calendario ni sus archivos en la nube: si lo pide, dilo.)",
  ].join(" ");
}

/** Separa lo que se dice de lo que hay que consultar en las cuentas de la persona. */
export function separarConsulta(respuesta: string): { texto: string; consulta: string | null } {
  const m = CONSULTA.exec(respuesta);
  return m ? { texto: respuesta.replace(CONSULTA, "").trim(), consulta: m[1]!.trim().slice(0, 1500) } : { texto: respuesta, consulta: null };
}
