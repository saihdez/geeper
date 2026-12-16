/**
 * Frases que arma el servidor o el worker en español y que llegan a la pantalla (errores de las rutas de API,
 * de los trabajos, avisos): lo que ya está guardado en la base no se puede traducir de otra forma, así que
 * se reconoce la frase conocida y se dice en el idioma de la interfaz. Lo que no está se deja tal cual.
 *
 * El texto en español de cada frase es el de «servidor.frases» (`mensajes/es/servidor.json` y `mensajes/es/frases/*.json`); las variables van entre
 * llaves («{nombre}») y se reconocen dentro del texto. Sin dependencias de React: sirve en los dos lados.
 */
import es from "../i18n/mensajes-es";

type Traductor = (clave: string, valores?: Record<string, string>) => string;

interface Plantilla { clave: string; re: RegExp; variables: string[] }
interface Indice { exactas: Map<string, string>; plantillas: Plantilla[] }

let indice: Indice | null = null;

const escapar = (s: string) => s.replace(/[.*+?^$()|[\]\\]/g, "\\$&");

function construir(): Indice {
  const frases: Record<string, string> = es.servidor.frases;
  const exactas = new Map<string, string>();
  const plantillas: Plantilla[] = [];
  for (const [clave, texto] of Object.entries(frases)) {
    const variables: string[] = [];
    if (!/\{\w+\}/.test(texto)) { exactas.set(texto, clave); continue; }
    const partes = texto.split(/\{(\w+)\}/);
    const re = partes.map((p, i) => (i % 2 ? (variables.push(p), "([\\s\\S]+?)") : escapar(p))).join("");
    plantillas.push({ clave, re: new RegExp(`^${re}$`), variables });
  }
  // La más específica (más texto fijo) primero.
  plantillas.sort((a, b) => b.re.source.length - a.re.source.length);
  return { exactas, plantillas };
}

/** La clave de «servidor.frases» de una frase conocida, con los valores que traía dentro. */
export function reconocerFrase(texto: string): { clave: string; valores: Record<string, string> } | null {
  indice ??= construir();
  const limpio = texto.trim();
  const exacta = indice.exactas.get(limpio);
  if (exacta) return { clave: exacta, valores: {} };
  for (const p of indice.plantillas) {
    const m = p.re.exec(limpio);
    if (m) return { clave: p.clave, valores: Object.fromEntries(p.variables.map((v, i) => [v, m[i + 1]!])) };
  }
  return null;
}

/** Las cifras con coma decimal del español («32,5 s», «1,4 GB») con punto: sólo se traduce a idiomas que usan punto. */
const conPunto = (valores: Record<string, string>) =>
  Object.fromEntries(Object.entries(valores).map(([k, v]) => [k, v.replace(/(\d),(\d)/g, "$1.$2")]));

/** Dice una frase conocida con `t` (los mensajes de «servidor.frases»); si no se conoce, la deja como viene. */
export function traducirFrase(texto: string, t: Traductor): string {
  const r = reconocerFrase(texto);
  return r ? t(r.clave, conPunto(r.valores)) : texto;
}

/**
 * Un error de ruta puede juntar varias frases con «; » y anteponer el campo («campo: frase», de la validación):
 * se traduce cada pedazo conocido y se deja el resto.
 */
export function traducirError(texto: string, t: Traductor): string {
  const entero = reconocerFrase(texto);
  if (entero) return t(entero.clave, conPunto(entero.valores));
  return texto.split("; ").map((pedazo) => {
    const m = /^([\w.]+): ([\s\S]+)$/.exec(pedazo);
    return m ? `${m[1]}: ${traducirFrase(m[2]!, t)}` : traducirFrase(pedazo, t);
  }).join("; ");
}
