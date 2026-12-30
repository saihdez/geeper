/**
 * Tomas repetidas en una grabación: quien habla se equivoca, vuelve a empezar la frase y vale la última. Reglas de
 * Video Editor Architect (Enrique Rocha, MIT, `herramientas/lib/tomas.ts`), con un cambio: allí la persona aprueba el
 * texto antes de cortar; aquí se corta solo, así que sólo es `segura` una toma que no pierde nada al quitarse (la
 * siguiente la repite entera, o quedó a medias). Lo parecido se ofrece y lo decide la persona.
 */
import type { Edicion } from "./ediciones";
import type { Proyecto } from "./esquema";
import { escenasEnLinea, tramoDe } from "./linea-escenas";
import { norm } from "./subtitulos";

/** Una palabra que suena, con su lugar en la escena y su tiempo en el video final (s). */
export interface PalabraEnLinea { escena: string; i: number; texto: string; inicio: number; fin: number; confianza?: number }

/** Las palabras que se oyen (sin las recortadas), en orden y en tiempo del video final. */
export function palabrasEnLinea(p: Proyecto): PalabraEnLinea[] {
  return escenasEnLinea(p).flatMap((e) => e.escena.palabras.flatMap((w, i) => {
    const tramo = e.tramos[tramoDe(e.tramos, (w.inicio + w.fin) / 2)];
    if (!tramo) return [];
    const base = e.inicio + tramo.enEscena - tramo.inicio;
    return [{ escena: e.escena.id, i, texto: w.texto, inicio: base + Math.max(tramo.inicio, w.inicio), fin: base + Math.min(tramo.fin, w.fin), confianza: w.confianza }];
  }));
}

export interface Toma {
  /** Las palabras que sobran, [desde, hasta) sobre la lista que se analizó. */
  desde: number;
  hasta: number;
  texto: string;
  /** La frase que se queda. */
  queda: string;
  segura: boolean;
}

/** Una pausa más larga que esto (s) entre dos palabras también separa frases. */
const PAUSA_FRASE = 0.6;
/** Sólo se comparan frases que empiezan a menos de esto (s) del final de la anterior. */
const CERCANIA = 10;
const PARECIDO = 0.6;
const ARRANQUE = 3;
/** Una frase completa de menos palabras que esto se repite a propósito («Es gratis. Es gratis de verdad»). */
const COMPLETA_MINIMA = 4;

const CIERRA = /[.?!;]["'”’»)\]]*$/u;
const A_MEDIAS = /(\.\.\.|…|[-–—,])["'”’»)\]]*$/u;
const ABRE = /^["'“‘«([]*[¿¡]/u;
/** Nadie termina una frase con estas palabras: si es la última, quedó a medias («Vas a.»). */
const SUELTAS = new Set("a al ante con contra de del desde e el en entre es esta este hacia hasta la las lo los mas me mi muy ni nos o para pero por porque que se si sin sobre son su sus te tu tus u un una unas unos va vamos vas voy y".split(" "));

/** La palabra para comparar: whisper escribe distinto lo que suena igual («Bas» y «Vas»). */
const clave = (t: string) => norm(t).replace(/v/g, "b").replace(/z/g, "s").replace(/(^|[^c])h/g, "$1");

/** Cuántas palabras tienen en común, en el mismo orden. */
function comunes(a: string[], b: string[]): number {
  let previa = new Array<number>(b.length + 1).fill(0);
  for (const x of a) {
    const actual = [0];
    for (let j = 1; j <= b.length; j++) actual[j] = x === b[j - 1] ? previa[j - 1]! + 1 : Math.max(previa[j]!, actual[j - 1]!);
    previa = actual;
  }
  return previa[b.length]!;
}

type PalabraDicha = { texto: string; inicio: number; fin: number };
interface Frase { desde: number; hasta: number; claves: string[]; texto: string; aMedias: boolean }

/** Si después de esta palabra empieza otra frase. */
function terminaFrase(w: PalabraDicha, sig: PalabraDicha | undefined): boolean {
  return !sig || CIERRA.test(w.texto) || /…["'”’»)\]]*$/u.test(w.texto) || ABRE.test(sig.texto) || sig.inicio - w.fin > PAUSA_FRASE;
}

function partirEnFrases(palabras: PalabraDicha[]): Frase[] {
  const frases: Frase[] = [];
  let desde = 0;
  palabras.forEach((w, j) => {
    if (!terminaFrase(w, palabras[j + 1])) return;
    const suyas = palabras.slice(desde, j + 1);
    const claves = suyas.map((x) => clave(x.texto)).filter(Boolean);
    if (claves.length) frases.push({ desde, hasta: j + 1, claves, texto: suyas.map((x) => x.texto).join(" "), aMedias: A_MEDIAS.test(w.texto) || !CIERRA.test(w.texto) || SUELTAS.has(norm(w.texto)) });
    desde = j + 1;
  });
  return frases;
}

/** «Hola a todos, hoy te quiero contar. Hoy te quiero contar cómo…»: sólo sobra el final de la primera. */
function finalRepetido(palabras: PalabraDicha[], a: Frase, junto: Frase): Toma | null {
  for (let k = Math.min(a.claves.length, junto.claves.length) - 1; k >= ARRANQUE; k--) {
    if (!a.claves.slice(-k).every((c, x) => c === junto.claves[x])) continue;
    // Las palabras sin letras («—») no tienen clave: se cuentan las que sí.
    let desde = a.hasta;
    for (let faltan = k; faltan > 0; ) if (clave(palabras[--desde]!.texto)) faltan--;
    return { desde, hasta: a.hasta, texto: palabras.slice(desde, a.hasta).map((x) => x.texto).join(" "), queda: junto.texto, segura: true };
  }
  return null;
}

/** La última palabra pudo quedar cortada: «hoy te quiero con…» → «hoy te quiero contar». */
function quedoCortada(a: Frase, b: Frase): boolean {
  const ultima = a.claves.at(-1)!;
  const entera = b.claves[a.claves.length - 1];
  return a.aMedias && a.claves.length > 1 && ultima.length >= 2 && !!entera && entera !== ultima && entera.startsWith(ultima);
}

/** Si `b` vuelve a decir `a`: "segura" si no se pierde nada al quitar `a`, "dudosa" si sólo se parece. */
function comoSeRepite(a: Frase, b: Frase, seguidas: boolean): "segura" | "dudosa" | null {
  const A = quedoCortada(a, b) ? a.claves.slice(0, -1) : a.claves;
  const total = comunes(A, b.claves);
  const empiezaIgual = (k: number) => k > 0 && A.length >= k && A.slice(0, k).every((c, x) => b.claves[x] === c);

  if (a.aMedias && empiezaIgual(A.length) && (A.length > 1 || seguidas)) return "segura";
  // Sin cerrar no basta para decir que sobra: puede ser una pausa a mitad de una frase que sigue.
  if (A_MEDIAS.test(a.texto) && !a.texto.endsWith(",") && empiezaIgual(ARRANQUE) && b.claves.length >= A.length) return "segura";
  const parecido = (2 * total) / (A.length + b.claves.length) >= PARECIDO;
  // «Esto funciona. Esto no funciona»: dicen lo contrario aunque una contenga a la otra.
  const contraria = b.claves.includes("no") !== a.claves.includes("no");
  if (total === A.length && A.length >= COMPLETA_MINIMA && !contraria && (parecido || empiezaIgual(A.length))) return "segura";
  if (total >= ARRANQUE && parecido) return "dudosa";
  return empiezaIgual(ARRANQUE) && b.claves.length * 2 >= A.length ? "dudosa" : null;
}

export function detectarTomas(palabras: PalabraDicha[]): Toma[] {
  const frases = partirEnFrases(palabras);
  const cerca = (a: Frase, b: Frase) => palabras[b.desde]!.inicio - palabras[a.hasta - 1]!.fin < CERCANIA;
  return frases.flatMap((a, n) => {
    const junto = frases[n + 1];
    const final = junto && cerca(a, junto) ? finalRepetido(palabras, a, junto) : null;
    if (final) return [final];
    for (const b of frases.slice(n + 1)) {
      if (!cerca(a, b)) break;
      const repite = comoSeRepite(a, b, b === junto);
      if (repite) return [{ desde: a.desde, hasta: a.hasta, texto: a.texto, queda: b.texto, segura: repite === "segura" }];
    }
    return [];
  });
}

/** Las ediciones que quitan esas tomas. Una escena que se queda sin palabras se quita entera. */
export function quitarTomas(p: Proyecto, palabras: PalabraEnLinea[], tomas: Toma[]): Edicion[] {
  const fuera = new Set(tomas.flatMap((t) => palabras.slice(t.desde, t.hasta)));
  return [...new Set(palabras.map((w) => w.escena))].flatMap((escena): Edicion[] => {
    const suyas = palabras.filter((w) => w.escena === escena);
    if (suyas.every((w) => fuera.has(w))) return [{ tipo: "quitarEscena", escena }];
    const out: Edicion[] = [];
    for (let k = 0; k < suyas.length; k++) {
      if (!fuera.has(suyas[k]!)) continue;
      const primera = k;
      while (suyas[k + 1] && fuera.has(suyas[k + 1]!)) k++;
      out.push({ tipo: "recortarPalabras", escena, desde: suyas[primera]!.i, hasta: suyas[k]!.i + 1 });
    }
    return out;
  });
}
