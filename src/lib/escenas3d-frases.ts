/**
 * «Explica por puntos» (Escenas 3D, personaje): cuándo empieza y termina cada frase y qué punto del cartel
 * se resalta en cada una. Funciones puras.
 */

export interface Tiempo {
  inicio: number;
  fin: number;
}
export interface Frase3d extends Tiempo {
  /** Índice del punto resaltado, o -1 (todavía ninguno). */
  punto: number;
}

/** Silencio que se pone entre las frases que dice Geeper, y el mínimo para separar frases en una grabación. */
export const PAUSA_FRASE = 0.25;

/** El diálogo en frases (puntos, signos y renglones), sin perder la puntuación. */
export function partirFrases(texto: string): string[] {
  return (texto.match(/[^.!?…\n]+[.!?…]*/g) ?? []).map((f) => f.trim()).filter((f) => /[\p{L}\p{N}]/u.test(f));
}

/** Cada frase por separado, una detrás de otra con una pausa: los tiempos salen exactos. */
export function tiemposDeFrases(duraciones: number[], pausa = PAUSA_FRASE): Tiempo[] {
  let t = 0;
  return duraciones.map((d) => {
    const r = { inicio: t, fin: t + d };
    t = r.fin + pausa;
    return r;
  });
}

/** En una grabación, las frases son los tramos entre silencios largos de la boca (la forma «X»). */
export function frasesPorSilencios(boca: { start: number; end: number; value: string }[], segundos: number, minimo = PAUSA_FRASE): Tiempo[] {
  const out: Tiempo[] = [];
  let desde = 0;
  for (const c of boca) {
    if (c.value !== "X" || c.end - c.start < minimo - 1e-6) continue;
    if (c.start - desde > 0.2) out.push({ inicio: desde, fin: c.start });
    desde = c.end;
  }
  if (segundos - desde > 0.2) out.push({ inicio: desde, fin: segundos });
  return out;
}

const raices = (t: string) => (t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/[a-z0-9]{4,}/g) ?? []).map((p) => p.slice(0, 5));

/**
 * Qué punto va en cada frase. Cada punto empieza en la primera frase libre que comparte una palabra con él (así
 * un saludo al principio no corre todo); si ninguna, en la siguiente en orden. Con menos frases que puntos,
 * el tiempo se reparte en partes iguales. `textos` es null en una grabación (no se sabe qué dice cada tramo).
 */
export function frasesConPuntos(puntos: string[], tiempos: Tiempo[], textos: string[] | null): Frase3d[] {
  const n = puntos.length;
  if (!n || !tiempos.length) return [];
  if (tiempos.length < n) {
    const desde = tiempos[0]!.inicio;
    const cada = (tiempos.at(-1)!.fin - desde) / n;
    return puntos.map((_, i) => ({ inicio: desde + cada * i, fin: desde + cada * (i + 1), punto: i }));
  }
  const comienzos: number[] = [];
  let libre = 0;
  puntos.forEach((p, i) => {
    const ultimo = tiempos.length - (n - i);
    const mias = new Set(raices(p));
    const igual = textos?.findIndex((t, j) => j >= libre && j <= ultimo && raices(t).some((r) => mias.has(r))) ?? -1;
    const j = igual >= 0 ? igual : Math.min(libre, ultimo);
    comienzos.push(j);
    libre = j + 1;
  });
  return tiempos.map((t, j) => ({ ...t, punto: comienzos.filter((c) => c <= j).length - 1 }));
}
