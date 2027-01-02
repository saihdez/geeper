/**
 * Qué acciones de la IA en un programa abierto esperan el «sí» de la persona (pantalla-control.ts). La IA declara el
 * efecto de cada tanda y Geeper lo revisa por su cuenta: declarar sólo puede sumar una pregunta, nunca quitarla.
 * Ideas de Opensky (Saad Kamal) y Freefall (Walid Boulanouar), los dos MIT; el código es propio.
 */
import type { Accion } from "./pantalla-control";

/** Lo que la IA dice que causa una tanda. */
export const EFECTOS = ["ninguno", "borra", "envia", "paga", "instala"] as const;
/** Por qué se pregunta. «secreto»: va a escribir una clave o una tarjeta. */
export type Riesgo = Exclude<(typeof EFECTOS)[number], "ninguno"> | "secreto";

const NEGADO = "(?<!\\b(?:sin|no|without|not) )";
/** Lo que no se deshace, en el paso que la IA le cuenta a la persona (sin tildes ni lo que va entre comillas). */
const DICHO: [Riesgo, RegExp][] = [
  ["paga", new RegExp(`${NEGADO}\\b(?:pag(?:a|ar|o)|compr(?:a|ar|o)|pay|buy|purchase)\\b`)],
  ["envia", new RegExp(`${NEGADO}\\b(?:envi(?:a|ar|o)|publi(?:ca|car|co|sh)|send)\\b`)],
  ["borra", new RegExp(`${NEGADO}\\b(?:(?:borr|elimin|sobr?e?escrib|descart|delet|overwrit|discard)\\w*|vaci(?:a|ar) (?:el|la|los|las|todo)|reemplaz\\w* .*archivo|cierr\\w* .*sin guardar)\\b`)],
];
const CIERRA_DOCUMENTO = /^ctrl\+(shift\+)?(w|f4)$/;
/** Mayúsculas+Supr borra sin pasar por la papelera. */
const BORRA_DEL_TODO = /^(?=.*\bshift\b).*\+delete$/;
const CLAVE = /\b(?:sk|pk|rk|ghp|gho|ghs|github_pat|glpat|xox[abprs]|nvapi|AKIA|AIza|sbp|eyJ)[-_]?[\w.-]{16,}|PRIVATE KEY/;

/** Si un texto trae una clave de acceso o un número de tarjeta que pasa su cuenta de control (función pura). */
export function traeSecreto(texto: string): boolean {
  if (CLAVE.test(texto)) return true;
  return (texto.match(/(?<![\d.])\d(?:[ -]?\d){12,18}(?![\d.])/g) ?? []).some((n) => {
    const suma = [...n.replace(/\D/g, "")].reverse().reduce((s, c, i) => s + (i % 2 ? [0, 2, 4, 6, 8, 1, 3, 5, 7, 9][Number(c)]! : Number(c)), 0);
    return suma > 0 && suma % 10 === 0;
  });
}

/** Lo que Geeper reconoce solo en una tanda, sin creerle a la IA (función pura). */
export function riesgoDe(paso: string, acciones: Pick<Accion, "accion" | "teclas" | "texto">[]): Riesgo | null {
  // Sin tildes, sin signos invisibles que parten una palabra y sin lo que va entre comillas (es lo que se escribe).
  const dicho = paso.toLowerCase().normalize("NFD").replace(/[\p{M}\p{Cf}]/gu, "").replace(/«[^»]*»|"[^"]*"|“[^”]*”/g, "");
  const porPaso = DICHO.find(([, r]) => r.test(dicho))?.[0];
  if (porPaso) return porPaso;
  if (acciones.some((a) => a.accion === "escribir" && traeSecreto(a.texto ?? ""))) return "secreto";
  const borra = acciones.some((a, i) => {
    const teclas = (a.accion === "tecla" && a.teclas?.toLowerCase().replaceAll(" ", "")) || "";
    // Borrar para escribir otra cosa encima es corregir, no perder.
    return CIERRA_DOCUMENTO.test(teclas) || BORRA_DEL_TODO.test(teclas) || (teclas === "delete" && acciones[i + 1]?.accion !== "escribir");
  });
  return borra ? "borra" : null;
}
