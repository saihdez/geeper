/** Línea de tiempo derivada de geeper.json: la posición de cada escena sale del orden, no se guarda. */
import type { Proyecto } from "./esquema";
import { caracteresPorLinea, type OpcionesFormato } from "./formatos";
import { burbujaAbajo } from "./burbuja";
import { agrupar, aplicarCorrecciones, lineas, reemplazar, type Ficha } from "./subtitulos";
import { ENTRADA, escenasEnLinea, tramoDe, type EscenaEnLinea } from "./linea-escenas";

export { ENTRADA, duracionEscenas, escenasEnLinea, tramoDe, tramosDeVoz, type EscenaEnLinea, type Tramo } from "./linea-escenas";

export interface Grupo {
  /** Palabras mostradas, en tiempo de la línea final. */
  fichas: (Ficha & { escena: string })[];
  texto: string;
  inicio: number;
  fin: number;
  escena: string;
}

/**
 * Lo más que puede durar una palabra en pantalla (s). Idea de Cap (`MAX_CAPTION_WORD_DURATION`,
 * `crates/project/src/caption_words.rs`): una palabra «larga» suele ser whisper estirándola sobre una pausa.
 */
export const MAX_DURACION_PALABRA = 2.5;

/**
 * Palabras mostradas de una escena, ya en tiempo de la línea final. Una palabra cuyo centro cae en un
 * recorte no se muestra; las demás se acomodan al tramo que las contiene.
 */
function fichasDeEscena(p: Proyecto, e: EscenaEnLinea): (Ficha & { escena: string })[] {
  const desde = e.voz.rango.inicio;
  const hasta = desde + e.voz.rango.duracion;
  return reemplazar(aplicarCorrecciones(e.escena.palabras, e.escena.correcciones), p.mostrar)
    // Sólo lo que suena dentro del rango del clip de voz (recortado al borde).
    .filter((f) => f.fin > desde + 0.01 && f.inicio < hasta - 0.01)
    .flatMap((f) => {
      const ini = Math.max(desde, f.inicio);
      const fin = Math.min(hasta, f.fin);
      const k = tramoDe(e.tramos, (ini + fin) / 2);
      if (k < 0) return [];
      const x = e.tramos[k]!;
      const a = Math.max(x.inicio, ini);
      const b = Math.min(x.fin, fin);
      const base = e.inicio + x.enEscena - x.inicio;
      // Tope por palabra: whisper a veces estira la última sobre un silencio y el subtítulo se queda.
      return [{ ...f, inicio: base + a, fin: base + Math.max(a + 0.02, Math.min(b, a + MAX_DURACION_PALABRA)), escena: e.escena.id }];
    });
}

/**
 * Grupos de subtítulos de todo el video: se agrupa por escena (como mpt_acabado) y después se
 * suaviza el ritmo en toda la línea, así un grupo puede cruzar un corte si eso lo hace legible.
 */
export function todosLosGrupos(p: Proyecto): Grupo[] {
  const cpl = caracteresPorLinea(p.formato, opcionesDe(p));
  const escenas = escenasEnLinea(p);
  const porEscena = escenas.flatMap((e) => agrupar(fichasDeEscena(p, e)).flatMap((g) => partirEnDosLineas(g, cpl)));
  const fin = ENTRADA + escenas.reduce((s, e) => s + e.duracion, 0);
  return suavizarRitmo(porEscena, cpl, fin).map((g) => ({
    fichas: g,
    texto: g.map((f) => f.texto).join(" "),
    inicio: g[0]!.inicio,
    fin: g[g.length - 1]!.fin,
    escena: g[0]!.escena,
  }));
}

/**
 * Opciones de formato que dependen del proyecto: las plataformas de destino estrechan la banda segura, y
 * con el presentador en una esquina de abajo los subtítulos se corren a su lado (burbuja.ts).
 */
export function opcionesDe(p: Pick<Proyecto, "plataformas"> | Proyecto): OpcionesFormato {
  const o: OpcionesFormato = { plataformas: p.plataformas };
  const burbuja = "pistas" in p ? burbujaAbajo(p, o) : undefined;
  return burbuja ? { ...o, burbuja } : o;
}

/** Grupos que empiezan en una escena (para editarlos en la UI). */
export function gruposDeEscena(p: Proyecto, e: EscenaEnLinea, todos = todosLosGrupos(p)): Grupo[] {
  return todos.filter((g) => g.escena === e.escena.id);
}

/** Si un grupo no cabe en 2 líneas del formato, lo parte por la mitad (en palabras) hasta que quepa. */
export function partirEnDosLineas<T extends Ficha>(g: T[], cpl: number): T[][] {
  const texto = g.map((f) => f.texto).join(" ");
  if (g.length <= 1 || lineas(texto, cpl).length <= 2) return [g];
  const m = Math.ceil(g.length / 2);
  return [...partirEnDosLineas(g.slice(0, m), cpl), ...partirEnDosLineas(g.slice(m), cpl)];
}

export const MAX_CPS = 17;

const textoDe = (g: Ficha[]) => g.map((f) => f.texto).join(" ");

export const ANTICIPO = 0.3;
export const PERMANENCIA = 0.6;

/**
 * Cuándo se ve cada grupo: aparece hasta 0,3 s antes de su primera palabra si hay silencio antes y
 * se queda hasta 0,6 s después de la última, sin pisar al siguiente. Lo usan el compilador, el QC y
 * el suavizado, así lo medido es exactamente lo que se ve.
 */
export function intervalos(grupos: { inicio: number; fin: number }[], finSubs: number): { ini: number; fin: number }[] {
  const ini = grupos.map((g, i) => {
    const previo = grupos[i - 1];
    const base = g.inicio - 0.04;
    // Anticipo sólo sobre silencio: nunca antes de que termine de sonar el grupo anterior.
    const anticipado = Math.max(g.inicio - ANTICIPO, Math.min(previo ? previo.fin : 0, base));
    return Math.max(0, Math.min(base, anticipado));
  });
  return grupos.map((g, i) => {
    const siguiente = ini[i + 1];
    const fin = Math.min(siguiente ?? finSubs, g.fin + PERMANENCIA, finSubs - 0.01);
    return { ini: ini[i]!, fin: Math.max(fin, ini[i]! + 0.2) };
  });
}

function ritmos<T extends Ficha>(grupos: T[][], fin: number): number[] {
  const iv = intervalos(grupos.map((g) => ({ inicio: g[0]!.inicio, fin: g[g.length - 1]!.fin })), fin);
  return grupos.map((g, i) => textoDe(g).length / (iv[i]!.fin - iv[i]!.ini));
}

/** Los repartos a un paso de éste, tocando sólo los grupos de `desde` a `hasta`: unir dos vecinos o pasar una palabra de uno al otro. */
function repartosCercanos<T extends Ficha>(gs: T[][], cpl: number, desde = 0, hasta = gs.length): T[][][] {
  const cabe = (g: T[]) => lineas(textoDe(g), cpl).length <= 2;
  const out: T[][][] = [];
  for (let j = Math.max(0, desde); j + 1 < Math.min(gs.length, hasta); j++) {
    const a = gs[j]!;
    const b = gs[j + 1]!;
    const poner = (...nuevos: T[][]) => out.push([...gs.slice(0, j), ...nuevos, ...gs.slice(j + 2)]);
    if (cabe([...a, ...b])) poner([...a, ...b]);
    // Pasar la última palabra de a al principio de b, o la primera de b al final de a.
    if (a.length > 1 && cabe([a[a.length - 1]!, ...b])) poner(a.slice(0, -1), [a[a.length - 1]!, ...b]);
    if (b.length > 1 && cabe([...a, b[0]!])) poner([...a, b[0]!], b.slice(1));
  }
  return out;
}

/** Cuántos grupos a cada lado del más rápido se tocan al probar dos pasos seguidos. */
const VECINDAD = 4;

/**
 * Une grupos vecinos mientras haya alguno por encima de 17 car./s y la unión baje el pico sin pasar
 * de 2 líneas: el texto queda más tiempo en pantalla y se lee mejor. Si ningún paso solo mejora, prueba
 * dos seguidos alrededor del más rápido (hacerle sitio en el vecino y después pasarle una palabra).
 */
export function suavizarRitmo<T extends Ficha>(grupos: T[][], cpl: number, fin: number): T[][] {
  const exceso = (gs: T[][]) => ritmos(gs, fin).reduce((acc, c) => acc + Math.max(0, c - MAX_CPS) ** 2, 0);
  let gs = grupos;
  let actual = exceso(gs);
  const mejorar = (candidatos: T[][][]): boolean => {
    let mejor: T[][] | null = null;
    for (const c of candidatos) {
      const valor = exceso(c);
      if (valor < actual - 1e-9) { mejor = c; actual = valor; }
    }
    if (mejor) gs = mejor;
    return mejor !== null;
  };
  for (let vuelta = 0; vuelta < 400 && actual > 0; vuelta++) {
    if (mejorar(repartosCercanos(gs, cpl))) continue;
    const r = ritmos(gs, fin);
    const peor = r.indexOf(Math.max(...r));
    const [desde, hasta] = [peor - VECINDAD, peor + VECINDAD + 1];
    if (!mejorar(repartosCercanos(gs, cpl, desde, hasta).flatMap((x) => repartosCercanos(x, cpl, desde, hasta)))) break;
  }
  return gs;
}

const marcaSrt = (s: number) => {
  const ms = Math.max(0, Math.round(s * 1000));
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(Math.floor(ms / 3_600_000))}:${p(Math.floor(ms / 60_000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};

/**
 * Subtítulos SRT con los mismos intervalos que anima el compilador (ver `intervalos`), para subirlos
 * junto al video: las plataformas los usan para accesibilidad y búsqueda aunque estén quemados.
 */
export function aSrt(grupos: { texto: string; inicio: number; fin: number }[], finSubs: number): string {
  const iv = intervalos(grupos, finSubs);
  return grupos.map((g, i) => `${i + 1}\n${marcaSrt(iv[i]!.ini)} --> ${marcaSrt(iv[i]!.fin)}\n${g.texto.trim()}\n`).join("\n");
}
