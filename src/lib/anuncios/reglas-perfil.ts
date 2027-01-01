/**
 * Las reglas de lo que se dice que salen del perfil de cada negocio (su memoria, `src/lib/memoria.ts`), para
 * revisar una campaña. Geeper no trae ninguna lista fija: «Lo que nunca dirías» es la lista de frases
 * prohibidas y «Antes de publicar un precio» es el chequeo de precios. Un producto (Farol de Dimerso) cumple
 * también las de su empresa. Pura: el servidor lee los perfiles (src/servicios/anuncios/reglas.ts).
 */
import { llano, type Memoria } from "../memoria";

export interface FraseNunca {
  texto: string;
  /** El negocio de cuyo perfil sale (para decir de dónde viene la regla). */
  de: string;
}

export interface ChequeoPrecios {
  /** Los negocios que lo piden. */
  de: string[];
  lugares: string[];
  /** El más corto de los que lo piden. */
  dias: number;
}

export interface ReglasPerfil {
  nunca: FraseNunca[];
  precios: ChequeoPrecios | null;
}

export const SIN_REGLAS: ReglasPerfil = { nunca: [], precios: null };

/** Junta las reglas de varios perfiles, en orden (el del negocio primero, después su empresa). */
export function reglasDe(perfiles: { nombre: string; memoria: Memoria }[]): ReglasPerfil {
  const nunca: FraseNunca[] = [];
  const vistas = new Set<string>();
  let precios: ChequeoPrecios | null = null;
  for (const { nombre, memoria } of perfiles) {
    for (const texto of memoria.voz?.nunca ?? []) {
      const clave = `${llano(texto)}|${texto.replace(/[\p{L}\p{N}\s]/gu, "")}`;
      if (!llano(texto) || vistas.has(clave)) continue;
      vistas.add(clave);
      nunca.push({ texto, de: nombre });
    }
    const p = memoria.precios;
    if (p?.revisar) {
      precios = precios
        ? { de: [...precios.de, nombre], lugares: [...new Set([...precios.lugares, ...p.lugares])], dias: Math.min(precios.dias, p.dias) }
        : { de: [nombre], lugares: [...p.lugares], dias: p.dias };
    }
  }
  return { nunca, precios };
}

/**
 * ¿El texto dice un precio? Un signo de moneda junto a una cifra, una cifra con el nombre o el código de una
 * moneda, «al mes» o «por mes» con una cifra, o la palabra «precio». Sirve para cualquier país.
 */
const SIGNO_CON_CIFRA = /[₡$€£¥₲₱₹₩₫₦₴₽]\s?\d|\d\s?[₡$€£¥₲₱₹₩₫₦₴₽]/u;
const MONEDA_CON_CIFRA =
  /\d[\d.,\s]*\s?(?:colon(?:es)?|dolar(?:es)?|peso(?:s)?|euro(?:s)?|sol(?:es)?|quetzal(?:es)?|lempira(?:s)?|cordoba(?:s)?|balboa(?:s)?|bolivar(?:es)?|guarani(?:es)?|real(?:es)?|usd|crc|mxn|cop|pen|clp|ars|gtq|hnl|nio|pab|dop|uyu|pyg|bob|eur|brl)\b/;
const POR_MES = /\d\s*(?:al|por|cada|\/)\s*(?:mes|ano|semana|dia|hora)\b/;
const PALABRA = /\bprecios?\b|\bcuesta(?:n)?\b|\bvale(?:n)? solo\b|\bmensualidad\b|\btarifa(?:s)?\b/;

export function hablaDePrecio(texto: string): boolean {
  if (SIGNO_CON_CIFRA.test(texto)) return true;
  const t = texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return MONEDA_CON_CIFRA.test(t) || POR_MES.test(t) || PALABRA.test(t);
}

/** Días entre dos fechas «año-mes-día»; null si alguna no se entiende. */
export function diasEntre(desde: string, hasta: string): number | null {
  const a = Date.parse(`${desde.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${hasta.slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86_400_000) : null;
}
