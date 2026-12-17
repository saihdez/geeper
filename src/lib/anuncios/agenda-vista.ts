/**
 * Cuentas de días del calendario de Anuncios (pantalla `/anuncios/calendario`). Puras: sin red ni reloj propio.
 *
 * Los días van como texto `AAAA-MM-DD`; para sumar se usan fechas UTC, que no tienen horario de verano, así
 * un día nunca se corre. Las semanas empiezan el lunes, como los calendarios de las plantillas.
 */
import type { ItemAgenda } from "./agenda";
import type { ProductoDimerso } from "./esquema";

export const REDES_AGENDA = ["youtube", "tiktok", "instagram", "facebook", "linkedin"] as const;
export type RedAgenda = (typeof REDES_AGENDA)[number];

export type VistaAgenda = "mes" | "semana";

/** Valor de los filtros para «de ningún producto» o «sin campaña». */
export const NINGUNO = "ninguno";

export interface FiltrosAgenda {
  producto: ProductoDimerso | typeof NINGUNO | null;
  red: RedAgenda | null;
  campana: string | null;
  /** Id de «Mis negocios»; sin valor, todos. */
  negocio?: string | null;
}

const DIA = /^(\d{4})-(\d{2})-(\d{2})$/;
const aUtc = (dia: string) => {
  const m = DIA.exec(dia)!;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
};
const deUtc = (d: Date) => d.toISOString().slice(0, 10);

export function esDia(texto: string | null | undefined): texto is string {
  return !!texto && DIA.test(texto) && deUtc(aUtc(texto)) === texto;
}

export function sumarDias(dia: string, n: number): string {
  const d = aUtc(dia);
  d.setUTCDate(d.getUTCDate() + n);
  return deUtc(d);
}

/** El primer día del mes, n meses después (o antes). */
export function sumarMeses(dia: string, n: number): string {
  const d = aUtc(dia);
  return deUtc(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)));
}

export function lunesDe(dia: string): string {
  return sumarDias(dia, -((aUtc(dia).getUTCDay() + 6) % 7));
}

/** El día de referencia de la vista: el 1.º del mes o el lunes de la semana. */
export function inicioDeVista(vista: VistaAgenda, dia: string): string {
  return vista === "mes" ? sumarMeses(dia, 0) : lunesDe(dia);
}

/** Los días visibles, en semanas de lunes a domingo (el mes completa sus semanas con días vecinos). */
export function semanasDe(vista: VistaAgenda, dia: string): string[][] {
  const desde = lunesDe(inicioDeVista(vista, dia));
  const hasta = vista === "mes" ? sumarDias(lunesDe(sumarDias(sumarMeses(dia, 1), -1)), 6) : sumarDias(desde, 6);
  const semanas: string[][] = [];
  for (let d = desde; d <= hasta; d = sumarDias(d, 7)) semanas.push(Array.from({ length: 7 }, (_, i) => sumarDias(d, i)));
  return semanas;
}

/** Un paso adelante o atrás: un mes o una semana. */
export function moverVista(vista: VistaAgenda, dia: string, n: number): string {
  return vista === "mes" ? sumarMeses(dia, n) : sumarDias(lunesDe(dia), 7 * n);
}

const dos = (n: number) => String(n).padStart(2, "0");

/** Día y hora de un elemento en la hora de quien mira. null = todavía sin fecha. */
export function cuandoDe(item: ItemAgenda): { dia: string; hora: string } | null {
  if (item.tipo === "plan") return { dia: item.dia, hora: item.hora };
  if (!item.momento) return null;
  const d = new Date(item.momento);
  if (Number.isNaN(d.getTime())) return null;
  return { dia: `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`, hora: `${dos(d.getHours())}:${dos(d.getMinutes())}` };
}

export function filtrarAgenda(items: readonly ItemAgenda[], f: FiltrosAgenda): ItemAgenda[] {
  return items.filter(
    (i) =>
      (f.producto === null || (f.producto === NINGUNO ? i.producto === null : i.producto === f.producto)) &&
      (f.red === null || i.red === f.red) &&
      (!f.negocio || i.negocio === f.negocio) &&
      (f.campana === null || (f.campana === NINGUNO ? i.campanaId === null : i.campanaId === f.campana)),
  );
}

export interface EnElDia {
  item: ItemAgenda;
  hora: string;
}

/** Por día y en orden de hora; las que no tienen fecha van aparte. */
export function agruparPorDia(items: readonly ItemAgenda[]): { porDia: Map<string, EnElDia[]>; sinFecha: ItemAgenda[] } {
  const porDia = new Map<string, EnElDia[]>();
  const sinFecha: ItemAgenda[] = [];
  for (const item of items) {
    const c = cuandoDe(item);
    if (!c) {
      sinFecha.push(item);
      continue;
    }
    const lista = porDia.get(c.dia);
    if (lista) lista.push({ item, hora: c.hora });
    else porDia.set(c.dia, [{ item, hora: c.hora }]);
  }
  for (const lista of porDia.values()) lista.sort((a, b) => a.hora.localeCompare(b.hora) || a.item.titulo.localeCompare(b.item.titulo));
  return { porDia, sinFecha };
}

/** Cómo se ve cada elemento: lo hecho o publicado en verde, lo que falló en rojo, lo planeado en violeta. */
export type Tono = "plan" | "hecho" | "programada" | "en-curso" | "publicada" | "fallo" | "apagado";

export function tonoDe(item: ItemAgenda): Tono {
  if (item.tipo === "plan") return item.hecho ? "hecho" : "plan";
  switch (item.estado) {
    case "publicada":
      return "publicada";
    case "subiendo":
    case "procesando":
      return "en-curso";
    case "fallida":
      return "fallo";
    case "cancelada":
    case "borrador":
      return "apagado";
    default:
      return "programada";
  }
}
