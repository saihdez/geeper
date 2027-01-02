import type { Elemento } from "./github";
import { momentoPr, planNoConviene, SOLO_PR, type LotePrs, type PrDeLote, type PrTarea } from "./prs";

/** Las columnas del tablero: por dónde va cada PR (docs/DECISIONES.md §97). */
export const flujo = ["issue", "revisar", "plan", "cola", "trabajo", "listo", "integrando", "atencion", "fusionado", "cerrado"] as const;
export type ColumnaFlujo = typeof flujo[number];
/** Lo que hace mover un PR: pasa a la fila con ese trabajo, sale de ella o cancela la integración. */
export type Movimiento = PrDeLote["modo"] | "quitar" | "cancelar";
type ConTarea = { estado: string; pr?: PrTarea } | undefined;

const mismo = (e: Elemento) => (p: { producto: string; numero: number }) => p.producto === e.producto && p.numero === e.numero;
export const noConviene = (tarea: ConTarea) => !!tarea && momentoPr(tarea) === "aprobar" && planNoConviene(tarea.pr!.plan!);

export function columnaFlujo(e: Elemento, tarea: ConTarea, lote: LotePrs | null): ColumnaFlujo {
  if (e.columna !== "borrador" && e.columna !== "revision") return e.columna;
  const m = tarea && momentoPr(tarea);
  if (lote?.estado === "trabajando") {
    if (lote.pendientes.some(mismo(e))) return "cola";
    // Le tocó, pero la tarea todavía no lo refleja.
    const actual = lote.actuales.find(mismo(e));
    if (actual && !(m && SOLO_PR.includes(m))) return actual.modo === "integrar" ? "integrando" : "trabajo";
  }
  switch (m) {
    case undefined: case "descartada": return "revisar";
    case "aprobar": return noConviene(tarea) ? "atencion" : "plan";
    case "listo": case "sinPruebas": return "listo";
    case "integrando": return "integrando";
    case "integrado": return "fusionado";
    case "problema": case "cortada": return "atencion";
    default: return "trabajo";
  }
}

/** Soltar un PR en otra columna es aprobar ese paso; `null` si no se puede saltar ahí. */
export function mover(desde: ColumnaFlujo, hasta: ColumnaFlujo): Movimiento | null {
  if (desde === hasta) return null;
  if (desde === "cola") return hasta === "revisar" || hasta === "plan" || hasta === "listo" || hasta === "atencion" ? "quitar" : null;
  if (desde === "integrando") return hasta === "listo" ? "cancelar" : null;
  if (desde === "listo") return hasta === "integrando" ? "integrar" : null;
  if (desde === "revisar" && hasta === "plan") return "planear";
  return (desde === "revisar" || desde === "plan" || desde === "atencion") && (hasta === "trabajo" || hasta === "listo") ? "terminar" : null;
}

/** El paso siguiente con un botón, para el teléfono y el teclado. */
export const siguiente: Partial<Record<ColumnaFlujo, Movimiento>> = {
  revisar: "terminar", plan: "terminar", atencion: "terminar", listo: "integrar", cola: "quitar", integrando: "cancelar",
};
