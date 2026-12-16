/**
 * «Mejorar»: antes de enviar, un modelo reescribe lo que escribió la persona como una instrucción completa
 * (qué quiere, contexto, restricciones, cómo quiere la respuesta) y la deja en la barra como borrador.
 */
import { separarPensamiento } from "./charla";

export type ModoMejora = "charlar" | "cambiar";

const COMUN = `Reescribe el borrador de abajo como la mejor instrucción posible para un modelo de IA.
Reglas:
- Respeta la intención y los datos del borrador; no inventes hechos, nombres ni cifras. Si falta algo importante, déjalo como una pregunta corta entre corchetes, por ejemplo [¿para qué red social?].
- Escribe en el mismo idioma del borrador, con tuteo, claro y sin relleno.
- Devuelve sólo la instrucción reescrita: sin títulos como «Prompt mejorado», sin comillas, sin explicar qué cambiaste.`;

const PARA: Record<ModoMejora, string> = {
  charlar: `Incluye, si aplica: el objetivo, el contexto necesario, para quién es, las restricciones (largo, tono, formato) y cómo debe venir la respuesta (lista, pasos, tabla, ejemplos).`,
  cambiar: `Es un pedido para que un agente de código cambie el repositorio «{repo}». Incluye, si aplica: qué cambiar y dónde (pantalla, sección o archivo), cómo debe comportarse al terminar, qué no debe tocar, casos borde y cómo comprobar que funciona (pruebas, typecheck, revisar en pantalla).`,
};

/** El mensaje que se le manda al modelo para mejorar el borrador (pura). */
export function pedidoMejora(borrador: string, modo: ModoMejora, repo = ""): string {
  return `${COMUN}\n${PARA[modo].replace("{repo}", repo || "elegido")}\n\nBorrador:\n<<<\n${borrador.trim()}\n>>>`;
}

/** La respuesta del modelo, sin su razonamiento, comillas, bloques de código ni títulos (pura). */
export function limpiarMejora(respuesta: string): string {
  let t = (separarPensamiento(respuesta).respuesta || "").trim();
  const bloque = t.match(/^```[\w-]*\n([\s\S]*?)\n```$/);
  if (bloque) t = bloque[1]!.trim();
  t = t.replace(/^(\*\*)?(prompt|instrucci[oó]n)( mejorad[oa]| reescrit[oa])?:?(\*\*)?:?\s*\n?/i, "").trim();
  t = t.replace(/^<<<\s*|\s*>>>$/g, "").trim();
  if (/^["«“].*["»”]$/s.test(t)) t = t.slice(1, -1).trim();
  return t;
}
