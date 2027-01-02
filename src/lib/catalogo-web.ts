/**
 * Lo que vende una web, ya leído (productos-web.ts), y el Excel para cargarlo en Farol o en Booka. Puro: también
 * corre en el navegador. Las columnas son las que leen sus importadores (Farol `src/lib/catalog/excel-io.ts`,
 * Booka `lib/data-migration/presets.ts`): si allá cambian, cambian aquí. Los dos guardan colones con IVA incluido.
 */
import { strToU8, zipSync } from "fflate";

export interface ProductoWeb {
  nombre: string; que: string; precio: string; enlace: string;
  sku?: string; codigo?: string; categoria?: string;
  /** Minutos, si la página lo dice (servicios). */
  duracion?: number;
}

const MONEDA = String.raw`(?:US\$|RD\$|S\/\.?|R\$|[$€£₡]|\b(?:CRC|USD|MXN|EUR|COP|GTQ|PEN|ARS|CLP)\b)`;
const CIFRA = String.raw`\d+(?:[.,\s]\d{3})*(?:[.,]\d{1,2})?(?!\d)`;
/** «₡12 000», «desde $9 al mes», «25 €». También corre dentro de la página. */
export const PRECIO = String.raw`(?:(?:desde|from)\s+)?(?:${MONEDA}\s?${CIFRA}|${CIFRA}\s?${MONEDA})(?:\s?(?:\/|al|por|per|a)\s?(?:mes|año|month|year|mo|hora|hour|noche|night|persona|person)\b)?`;

/** «12 000», «12.000» y «1,299.50» → número. Sólo es decimal lo que va tras el último signo con 1 o 2 cifras. */
export function valorDe(precio: string): number {
  const n = precio.match(/\d[\d.,\s]*/)?.[0].trim() ?? "";
  const m = n.match(/^(.*?)(?:[.,](\d{1,2}))?$/s)!;
  return Number(`${m[1]!.replace(/\D/g, "")}.${m[2] ?? 0}`);
}

/** El signo del precio tal como se ve; "₡" para los colones y "" si no trae. */
export function monedaDe(precio: string): string {
  const m = precio.match(new RegExp(MONEDA, "i"))?.[0].toUpperCase() ?? "";
  return m === "CRC" ? "₡" : m;
}

/** «45 min», «1 h 30 min», «2 horas» → minutos; lo que no puede ser una cita (24 h) no cuenta. */
export function duracionDe(texto: string): number | undefined {
  const h = texto.match(/\b(\d{1,2})\s*(?:h|hrs?|horas?|hours?)\b(?:\s*(?:y\s*)?(\d{1,2})\s*(?:m|min\w*)\b)?/i);
  const min = h ? Number(h[1]) * 60 + Number(h[2] ?? 0) : Number(texto.match(/\b(\d{1,3})\s*min(?:s|utos?|utes?)?\b/i)?.[1]);
  return min >= 5 && min <= 480 ? min : undefined;
}

/** El catálogo de Marketing admite 80 letras. */
export const nombreCorto = (n: string) => (n.length > 80 ? n.slice(0, 80).replace(/\s+\S*$/, "") : n);

/** `general`: para cualquiera, con el precio y la moneda como están en la web. */
export type Destino = "general" | "farol" | "booka" | "bookaServicios";
export interface OpcionesArchivo {
  /** Cuántos colones vale 1 de cada moneda («$» → 510). */
  cambios: Record<string, number>;
  /** Productos: el CABYS de los elegidos; vacío = se completa después. */
  cabys: string;
  /** Booka: minutos de los servicios que no lo dicen. */
  minutos: number;
}
type Celda = string | number | null;

/** Las monedas de otros países que hay entre los precios: cada una necesita su cambio. */
export const monedasAjenas = (l: ProductoWeb[]) => [...new Set(l.map((p) => monedaDe(p.precio)).filter((m) => m && m !== "₡"))];

export function filasPara(destino: Destino, l: ProductoWeb[], o: OpcionesArchivo): Celda[][] {
  if (destino === "general") return [["Nombre", "Descripción", "Precio", "Moneda", "SKU", "Código de barras", "Categoría", "Página"],
    ...l.map((p) => [p.nombre, p.que || null, valorDe(p.precio) || null, monedaDe(p.precio) || null, p.sku ?? null, p.codigo ?? null, p.categoria ?? null, p.enlace || null])];
  // Sin moneda o sin cambio, la celda va vacía: el importador lo avisa, y 25 dólares nunca entran como ₡25.
  const colones = (p: ProductoWeb) => {
    const m = monedaDe(p.precio), cambio = m === "₡" ? 1 : (o.cambios[m] ?? 0);
    return Math.round(valorDe(p.precio) * cambio * 100) / 100 || null;
  };
  // «Categoría» y «Página» no las lee Farol: ayudan a completar el CABYS.
  if (destino === "booka") return [["Producto", "SKU", "Precio con IVA", "CABYS"], ...l.map((p) => [p.nombre, p.sku ?? null, colones(p), o.cabys || null])];
  return destino === "farol"
    ? [["Producto", "SKU", "Código de barras", "Precio", "CABYS", "Categoría", "Página"], ...l.map((p) => [p.nombre, p.sku ?? null, p.codigo ?? null, colones(p), o.cabys || null, p.categoria ?? null, p.enlace || null])]
    : [["Servicio", "Duración", "Precio con IVA", "Categoría"], ...l.map((p) => [p.nombre, p.duracion ?? o.minutos, colones(p), p.categoria ?? null])];
}

/** Un .xlsx de una hoja. El texto va como texto: un código «0074…» no pierde el cero y nada se toma por fórmula. */
export function xlsx(filas: Celda[][]): Uint8Array<ArrayBuffer> {
  const t = (s: string) => s.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const celda = (v: Celda, f: number, c: number) => {
    const r = `${String.fromCharCode(65 + c)}${f + 1}`;
    return v === null ? "" : typeof v === "number" ? `<c r="${r}"><v>${v}</v></c>` : `<c r="${r}" t="inlineStr"><is><t xml:space="preserve">${t(v)}</t></is></c>`;
  };
  const xml = (s: string) => strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>${s}`);
  const PAQ = "http://schemas.openxmlformats.org/package/2006", DOC = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const HOJA = "http://schemas.openxmlformats.org/spreadsheetml/2006/main", TIPO = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  return zipSync({
    "[Content_Types].xml": xml(`<Types xmlns="${PAQ}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="${TIPO}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${TIPO}.worksheet+xml"/></Types>`),
    "_rels/.rels": xml(`<Relationships xmlns="${PAQ}/relationships"><Relationship Id="rId1" Type="${DOC}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    "xl/workbook.xml": xml(`<workbook xmlns="${HOJA}" xmlns:r="${DOC}"><sheets><sheet name="Productos" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    "xl/_rels/workbook.xml.rels": xml(`<Relationships xmlns="${PAQ}/relationships"><Relationship Id="rId1" Type="${DOC}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`),
    "xl/worksheets/sheet1.xml": xml(`<worksheet xmlns="${HOJA}"><sheetData>${filas.map((f, i) => `<row r="${i + 1}">${f.map((v, c) => celda(v, i, c)).join("")}</row>`).join("")}</sheetData></worksheet>`),
  }) as Uint8Array<ArrayBuffer>;
}
