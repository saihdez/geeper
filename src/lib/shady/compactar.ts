/**
 * Resumir la conversación de ShadyAI («/compact»), como Claude Code: cuando lo que se envía al modelo se
 * acerca al tope, el mismo modelo resume lo anterior. El historial queda a la vista; al modelo le llegan el
 * resumen y lo que vino después. Sin red ni React.
 */
import { INICIO_RESUMEN, MAX_MENSAJE } from "./contexto";
import { separarPensamiento, TOPE_CHARLA } from "./charla";

/** Al llegar a esta parte del tope, se resume sola antes de enviar. */
export const UMBRAL_RESUMEN = 0.85;
/** Lo mínimo para que valga la pena resumir (desde el último resumen). */
export const MINIMO_PARA_RESUMIR = 3;

interface Msj { rol: "persona" | "ia"; texto: string; resumen?: boolean }

/** Lo que el modelo todavía ve: desde el último resumen (incluido) hasta el final. */
export function desdeUltimoResumen<M extends Msj>(mensajes: M[]): M[] {
  for (let i = mensajes.length - 1; i >= 0; i--) if (mensajes[i]!.resumen) return mensajes.slice(i);
  return mensajes;
}

const largo = (m: Msj) => (m.rol === "ia" ? separarPensamiento(m.texto).respuesta : m.texto).length;

/** Qué parte del tope ocupa lo que se enviaría (0 a 1). */
export function usoContexto(mensajes: Msj[], tope = TOPE_CHARLA): number {
  const total = desdeUltimoResumen(mensajes).reduce((a, m) => a + largo(m), 0);
  return Math.min(1, total / Math.max(1, tope));
}

/** ¿Conviene resumir antes de enviar? (pasó el umbral y hay algo que resumir) */
export function tocaResumir(mensajes: Msj[], tope = TOPE_CHARLA): boolean {
  return desdeUltimoResumen(mensajes).length >= MINIMO_PARA_RESUMIR && usoContexto(mensajes, tope) >= UMBRAL_RESUMEN;
}

/** El pedido al modelo para resumir lo que todavía ve (si no cabe, lo más viejo se corta). */
export function pedidoResumen(mensajes: Msj[], tope = TOPE_CHARLA): string {
  const charla = desdeUltimoResumen(mensajes)
    .map((m) => `${m.resumen ? "Resumen anterior" : m.rol === "persona" ? "Persona" : "ShadyAI"}: ${m.rol === "ia" ? separarPensamiento(m.texto).respuesta : m.texto}`)
    .join("\n\n");
  const inicio = INICIO_RESUMEN + " En español, en texto plano, en menos de 400 palabras. " +
    "Conserva lo que importa para seguir: el objetivo de la persona, las decisiones tomadas, datos concretos (nombres, números, archivos, " +
    "fechas), lo que quedó pendiente y cómo prefiere que le respondan. No agregues nada que no esté en la conversación.\n\n" +
    "--- Conversación ---\n";
  const fin = "\n--- Fin ---";
  const espacio = Math.min(tope, MAX_MENSAJE) - inicio.length - fin.length;
  if (espacio < 2) return inicio.slice(0, Math.max(0, tope - 1)) + "…";
  const cabe = charla.length > espacio ? `…${charla.slice(1 - espacio)}` : charla;
  return inicio + cabe + fin;
}

/** El mensaje que marca el resumen en el historial (va al modelo como contexto de la persona). */
export function mensajeResumen(texto: string): { rol: "persona"; texto: string; resumen: true } {
  return { rol: "persona", texto: `Resumen de lo conversado hasta aquí (lo anterior ya no se envía):\n${separarPensamiento(texto).respuesta}`, resumen: true };
}

/** La conversación como Markdown, para guardarla en un archivo. */
export function conversacionMarkdown(mensajes: (Msj & { visible?: string; motor?: string })[], titulo = "Conversación con ShadyAI"): string {
  const partes = mensajes.map((m) => m.resumen
    ? `> **Resumen**\n>\n> ${m.texto.replace(/\n/g, "\n> ")}`
    : `**${m.rol === "persona" ? "Tú" : `ShadyAI${m.motor ? ` (${m.motor})` : ""}`}:**\n\n${m.rol === "ia" ? separarPensamiento(m.texto).respuesta : (m.visible ?? m.texto)}`);
  return `# ${titulo}\n\n${partes.join("\n\n---\n\n")}\n`;
}
