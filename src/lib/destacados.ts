/**
 * Qué palabras de una grabación merecen salir grandes en pantalla: cifras, preguntas, nombres y «la clave es…».
 * Idea del director de Video Editor Architect (Enrique Rocha, MIT): siempre lo que se dijo, tal cual, corto y sin
 * amontonar. Aquí sólo entran las señales claras; ante la duda no se pone nada.
 */
import { UMBRAL_DUDOSA } from "./confianza";
import type { PalabraEnLinea } from "./tomas";
import { norm } from "./subtitulos";

export interface Destacado { texto: string; inicio: number; duracion: number }

const MAX_LETRAS = 26;
const MAX_PREGUNTA = 44;
const DURA = 1.8;
const DURA_PREGUNTA = 2.6;

const limpia = (t: string) => t.replace(/^[¿¡"'“”‘’«»([{—–-]+|[.,;:!?…"'“”‘’«»)\]}—–]+$/gu, "");
const cierraFrase = (t: string) => /[.!?…]["'”’»)]*$/u.test(t);
const cierra = (t: string) => /[.,;:!?…]["'”’»)]*$/u.test(t);
const mayuscula = (t: string) => t.charAt(0).toLocaleUpperCase("es") + t.slice(1);

const NUMEROS: Record<string, number> = Object.fromEntries(
  ("cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte " +
    "veintiuno veintidos veintitres veinticuatro veinticinco veintiseis veintisiete veintiocho veintinueve").split(" ").map((n, i) => [n, i]),
);
Object.assign(NUMEROS, { treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, doscientos: 200, trescientos: 300, quinientos: 500 });
const MONEDAS = new Set(["dolar", "dolares", "peso", "pesos", "euro", "euros"]);
/** Lo que sigue a una cantidad y no dice nada solo («3 de», «2 y»). */
const VACIAS = new Set("a al algo asi con cosas cosa de del el en es esta este la las lo los mas menos mil o para pero por que se si sin son su tu un una veces vez y ya millon millones".split(" "));

/** La cifra que empieza en `k`: su texto y cuántas palabras usa. Un número suelto no dice nada: no cuenta. */
function cifra(w: PalabraEnLinea[], k: number): { texto: string; usa: number } | null {
  const dicha = limpia(w[k]!.texto);
  const enDigitos = /^[$€]?\d[\d.,]*%?$/.test(dicha);
  const n = enDigitos ? dicha : NUMEROS[norm(dicha)]?.toString();
  if (!n) return null;
  if (/[%$€]/.test(n)) return { texto: n.replace("%", " %"), usa: 1 };
  if (cierra(w[k]!.texto) || !w[k + 1]) return null;
  const sig = limpia(w[k + 1]!.texto);
  const s = norm(sig);
  if (s === "%" || s === "porciento") return { texto: `${n} %`, usa: 2 };
  if (s === "por" && w[k + 2] && norm(w[k + 2]!.texto) === "ciento") return { texto: `${n} %`, usa: 3 };
  if ((s === "mil" || s.startsWith("millon")) && w[k + 2] && !cierra(w[k + 1]!.texto)) {
    const cosa = limpia(w[k + 2]!.texto);
    return VACIAS.has(norm(cosa)) ? null : { texto: `${n} ${sig} ${cosa}`, usa: 3 };
  }
  if (MONEDAS.has(s)) return { texto: `${n} ${sig}`, usa: 2 };
  // «A las 3 empezamos», «el 5 de mayo»: hace falta una cosa contada, en plural.
  return Number(n) > 1 && /^\p{Ll}{3,}s$/u.test(sig) && !VACIAS.has(s) ? { texto: `${n} ${sig}`, usa: 2 } : null;
}

/** Desde `k` hasta cerrar la idea, si es corta: lo que sigue a «la clave es» o «se llama». */
function hastaCerrar(w: PalabraEnLinea[], k: number, max: number): number {
  for (let j = k; j < Math.min(w.length, k + max); j++) if (cierra(w[j]!.texto)) return j + 1 - k;
  return 0;
}

const CLAVES = new Set(["clave", "secreto", "truco", "error", "problema", "solucion", "importante", "mejor", "resultado"]);

interface Candidato extends Destacado { puntaje: number; clave: string }

function candidatos(w: PalabraEnLinea[]): Candidato[] {
  const out: Candidato[] = [];
  const vistos = new Set<string>();
  const poner = (k: number, usa: number, texto: string, puntaje: number, max = MAX_LETRAS) => {
    const suyas = w.slice(k, k + usa);
    const clave = norm(texto.replace(/\s+/g, ""));
    // Una palabra que whisper oyó mal, en grande, es peor que nada.
    if (!usa || texto.length > max || texto.length < 2 || vistos.has(clave) || suyas.some((x) => (x.confianza ?? 1) < UMBRAL_DUDOSA)) return;
    vistos.add(clave);
    out.push({ texto: mayuscula(texto), inicio: suyas[0]!.inicio, duracion: max === MAX_PREGUNTA ? DURA_PREGUNTA : DURA, puntaje, clave });
  };
  const unir = (k: number, usa: number) => limpia(w.slice(k, k + usa).map((x) => x.texto).join(" "));

  for (let k = 0; k < w.length; k++) {
    const t = w[k]!.texto;
    const n = norm(t);
    const c = cifra(w, k);
    if (c) {
      poner(k, c.usa, c.texto, 5);
      k += c.usa - 1;
      continue;
    }
    if (/^["'«(]*¿/.test(t)) {
      const fin = w.slice(k, k + 9).findIndex((x) => /\?["'”»)]*$/.test(x.texto));
      if (fin > 0) poner(k, fin + 1, `¿${mayuscula(unir(k, fin + 1))}?`, 4, MAX_PREGUNTA);
    }
    if (n === "es" && k > 0 && CLAVES.has(norm(w[k - 1]!.texto)) && !cierra(t)) {
      const usa = hastaCerrar(w, k + 1, 5);
      poner(k + 1, usa, unir(k + 1, usa), 4.5);
    }
    if (n === "llama" && k > 0 && norm(w[k - 1]!.texto) === "se" && !cierra(t)) {
      const usa = hastaCerrar(w, k + 1, 3);
      poner(k + 1, usa, unir(k + 1, usa), 4.5);
    }
    // Un nombre propio: mayúscula que no viene de empezar la frase.
    if (k > 0 && !cierraFrase(w[k - 1]!.texto) && /^\p{Lu}[\p{L}\d]{2,}/u.test(limpia(t))) {
      let usa = 1;
      while (usa < 3 && w[k + usa] && !cierra(w[k + usa - 1]!.texto) && /^[\p{Lu}\d]/u.test(limpia(w[k + usa]!.texto))) usa++;
      poner(k, usa, unir(k, usa), 3);
      k += usa - 1;
    }
  }
  return out;
}

/** Los mejores, con al menos `cada` segundos entre uno y otro, dentro de [desde, hasta]. */
export function elegirDestacados(palabras: PalabraEnLinea[], o: { cada: number; desde: number; hasta: number }): Destacado[] {
  const elegidos: Candidato[] = [];
  for (const c of candidatos(palabras).sort((a, b) => b.puntaje - a.puntaje || a.inicio - b.inicio)) {
    if (c.inicio < o.desde || c.inicio + 1 > o.hasta) continue;
    if (elegidos.every((e) => Math.abs(e.inicio - c.inicio) >= o.cada)) elegidos.push(c);
  }
  return elegidos.sort((a, b) => a.inicio - b.inicio)
    .map(({ texto, inicio, duracion }) => ({ texto, inicio, duracion: Math.min(duracion, o.hasta - inicio) }));
}
