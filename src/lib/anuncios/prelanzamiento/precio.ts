/**
 * El precio que la gente aceptaría (Van Westendorp), de `founder-pricing/van_westendorp.py` (founder-skill,
 * MIT, © Jake Schincariol) pasado a TypeScript. Cada comprador contesta cuatro precios: tan barato que no
 * confiaría, una ganga, ya es caro y demasiado caro para comprar. Con eso se saca el rango aceptable.
 * Si los compradores son simulados, el rango sirve para elegir qué probar, no para fijar el precio.
 */

export type Respuesta = [muyBarato: number, ganga: number, caro: number, muyCaro: number];
export const CLAVES_PRECIO = ["muyBarato", "ganga", "caro", "muyCaro"] as const;

export interface PuntosPrecio {
  /** Debajo de este precio, demasiados piensan que es tan barato que no es bueno. */
  pmc: number | null;
  /** Arriba de este precio, demasiados dicen que es demasiado caro. */
  pme: number | null;
  /** Tantos dicen «muy barato» como «muy caro»: el de menos resistencia. */
  opp: number | null;
  /** Tantos dicen «ganga» como «caro». */
  ipp: number | null;
}

export interface ResultadoPrecio {
  n: number;
  descartadas: number;
  puntos: PuntosPrecio;
  medianas: Record<(typeof CLAVES_PRECIO)[number], number>;
}

function numero(v: unknown): number | null {
  const x = typeof v === "number" ? v : Number(String(v ?? "").replace(/[$\s]/g, "").replace(",", "."));
  return Number.isFinite(x) && x > 0 ? x : null;
}

/**
 * Lee las respuestas pegadas: una persona por línea con los cuatro precios separados por coma, punto y
 * coma, tabulador o espacios. Una línea incompleta o desordenada (el «muy barato» tiene que ser el menor
 * y el «muy caro» el mayor) se descarta y se cuenta.
 */
export function leerRespuestas(texto: string): { filas: Respuesta[]; descartadas: number } {
  const filas: Respuesta[] = [];
  let descartadas = 0;
  for (const linea of texto.split(/\r?\n/)) {
    if (!linea.trim() || /^[a-záéíóú_\s,;\t]+$/i.test(linea)) continue; // vacía o encabezado
    // Con «;» o tabulador la coma es decimal («6,50»); si no, la coma separa.
    const partes = (/[;\t]/.test(linea) ? linea.split(/[;\t]/) : linea.split(/[,\s]+/)).filter((s) => s.trim() !== "").map(numero);
    const [a, b, c, d] = partes;
    if (partes.length < 4 || a == null || b == null || c == null || d == null || !(a <= b && b <= c && c <= d)) {
      descartadas++;
      continue;
    }
    filas.push([a, b, c, d]);
  }
  return { filas, descartadas };
}

/** Primer precio en que la curva que sube alcanza a la que baja (interpolación lineal). */
function cruce(rejilla: number[], baja: number[], sube: number[]): number | null {
  for (let i = 1; i < rejilla.length; i++) {
    const d0 = sube[i - 1]! - baja[i - 1]!;
    const d1 = sube[i]! - baja[i]!;
    if (d0 <= 0 && 0 <= d1 && d1 !== d0) return rejilla[i - 1]! + (-d0 / (d1 - d0)) * (rejilla[i]! - rejilla[i - 1]!);
    if (d0 === 0) return rejilla[i - 1]!;
  }
  return null;
}

export function analizarPrecio(filas: Respuesta[], descartadas = 0): ResultadoPrecio {
  if (filas.length < 5) throw new Error(`Hacen falta al menos 5 respuestas completas (hay ${filas.length}).`);
  const n = filas.length;
  const lo = Math.min(...filas.map((r) => r[0]));
  const hi = Math.max(...filas.map((r) => r[3]));
  const paso = Math.max(0.01, Math.round(((hi - lo) / 400) * 100) / 100);
  const rejilla: number[] = [];
  for (let p = lo; p <= hi + 1e-9; p += paso) rejilla.push(Math.round(p * 1e4) / 1e4);
  const frac = (f: (r: Respuesta, p: number) => boolean) => rejilla.map((p) => filas.filter((r) => f(r, p)).length / n);
  const muyBarato = frac((r, p) => r[0] >= p);
  const ganga = frac((r, p) => r[1] >= p);
  const caro = frac((r, p) => r[2] <= p);
  const muyCaro = frac((r, p) => r[3] <= p);
  const puntos: PuntosPrecio = {
    pmc: cruce(rejilla, muyBarato, ganga.map((v) => 1 - v)),
    pme: cruce(rejilla, caro.map((v) => 1 - v), muyCaro),
    opp: cruce(rejilla, muyBarato, muyCaro),
    ipp: cruce(rejilla, ganga, caro),
  };
  const mediana = (i: number) => filas.map((r) => r[i]!).sort((a, b) => a - b)[Math.floor(n / 2)]!;
  return { n, descartadas, puntos, medianas: { muyBarato: mediana(0), ganga: mediana(1), caro: mediana(2), muyCaro: mediana(3) } };
}

/** Dónde queda un precio frente al rango aceptable; null si no hay rango. */
export function dondeQueda(p: PuntosPrecio, precio: number): "dentro" | "debajo" | "arriba" | null {
  if (p.pmc === null || p.pme === null) return null;
  return precio < p.pmc ? "debajo" : precio > p.pme ? "arriba" : "dentro";
}
