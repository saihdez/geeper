/**
 * El veredicto de «Antes de lanzar»: se calcula con los números, nunca lo escribe nadie ni la IA. Es el de
 * `founder-plan/compile.py` (founder-skill, MIT): «Listo» sólo si cada chequeo con datos pasa; «Todavía no»
 * si alguno falla (y dice cuál); «Falta información» si aún no hay números.
 */
import { calcular, dinero, type Economia, type Numeros } from "./economia";
import type { Comprador } from "./esquema";

export type Veredicto = "listo" | "todavia-no" | "falta";

export interface Chequeo {
  ok: boolean;
  texto: string;
}

export interface ResultadoVeredicto {
  veredicto: Veredicto;
  chequeos: Chequeo[];
  economia: Economia | null;
}

export const TITULO_VEREDICTO: Record<Veredicto, string> = {
  listo: "Listo para lanzar",
  "todavia-no": "Todavía no",
  falta: "Falta información",
};

export function tasaDeCompra(compradores: Comprador[]): number | null {
  return compradores.length ? compradores.filter((c) => c.decision === "compra").length / compradores.length : null;
}

export function calcularVeredicto(numeros: Numeros | null, compradores: Comprador[], minCompra: number): ResultadoVeredicto {
  const chequeos: Chequeo[] = [];
  let economia: Economia | null = null;
  if (numeros) {
    economia = calcular(numeros);
    const u = economia.unidad;
    const c = economia.contribucion;
    chequeos.push({
      ok: c > 0,
      texto: c > 0
        ? `Cada ${u} deja ${dinero(c, 2)} antes de los costos fijos (${Math.round(economia.contribucionPct * 100)} %).`
        : `Cada ${u} PIERDE ${dinero(-c, 2)} antes de los costos fijos.`,
    });
    const y = economia.gananciaAnio1;
    chequeos.push({ ok: y > 0, texto: y > 0 ? `El primer año deja ${dinero(y)} al operar.` : `El primer año PIERDE ${dinero(-y)} al operar.` });
    const cap = economia.capacidadPorDia;
    if (cap !== null) {
      const eq = economia.equilibrioPorDia;
      chequeos.push({
        ok: eq !== null && eq <= cap,
        texto: `Para no perder hacen falta ${eq === null ? "(nunca se alcanza)" : Math.ceil(eq)} ventas al día y caben ${cap}.`,
      });
    }
  }
  const tasa = tasaDeCompra(compradores);
  if (tasa !== null) {
    const compran = compradores.filter((c) => c.decision === "compra").length;
    chequeos.push({
      ok: tasa >= minCompra,
      texto: `${compran} de ${compradores.length} compradores simulados compran (${Math.round(tasa * 100)} %; se pide al menos ${Math.round(minCompra * 100)} %).`,
    });
  }
  const veredicto: Veredicto = !numeros ? "falta" : chequeos.every((c) => c.ok) ? "listo" : "todavia-no";
  return { veredicto, chequeos, economia };
}
