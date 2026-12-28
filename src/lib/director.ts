/**
 * La edición automática de una grabación de alguien hablando: quita las tomas repetidas, las muletillas y las
 * pausas, cambia el acercamiento y pone en grande lo importante. Puro: recibe el proyecto recién importado y devuelve
 * otro, para que quede como una versión aparte y se pueda volver a la grabación entera.
 */
import { z } from "zod";
import { elegirDestacados } from "./destacados";
import type { Edicion } from "./ediciones";
import { aplicarEdicion } from "./ediciones";
import { validarProyecto, type Proyecto } from "./esquema";
import { duracionEscenas, escenasEnLinea } from "./linea-escenas";
import { IDS_RITMO, PARTES, RITMOS, type Parte } from "./ritmo-grabacion";
import { detectarTomas, palabrasEnLinea, quitarTomas } from "./tomas";

/** Lo que hizo, guardado en `origen.director` del proyecto. */
export const HechoDirector = z.object({
  ritmo: z.enum(IDS_RITMO),
  tomas: z.number(),
  /** Segundos que se quitaron. */
  segundos: z.number(),
  destacados: z.number(),
  acercamientos: z.number(),
  sonidos: z.number(),
  /** Momentos (s de la grabación) que suenan y no se entendieron: no se cortaron. */
  sinEntender: z.array(z.number()),
  /** No se pudo ver el video de ejemplo: se usó el ritmo de siempre. */
  sinEjemplo: z.boolean().optional(),
});
export type HechoDirector = z.infer<typeof HechoDirector>;

export function hechoDe(p: Pick<Proyecto, "origen">): HechoDirector | null {
  const r = HechoDirector.safeParse(p.origen.director);
  return r.success ? r.data : null;
}

/** Los textos grandes que puso el director: se cuentan por su id. */
const ID_DESTACADO = "destacado-";
/** Lo que se acerca la imagen. Baja un poco para no cortar la cabeza: el borde de arriba no se mueve. */
const ACERCADO = { escala: 1.08, x: 0, y: 0.08 };

/**
 * Pausas largas donde suena algo casi tan fuerte como la voz (s de la grabación): lo que no se entendió, una risa o el
 * ruido de lo que se muestra. `db`: volumen de cada segundo.
 */
export function pausasConSonido(palabras: { inicio: number; fin: number }[], db: readonly number[]): { inicio: number; fin: number }[] {
  const mediana = (a: number[]) => a.sort((x, y) => x - y)[a.length >> 1] ?? -Infinity;
  const hablando = mediana(db.filter((_, s) => palabras.some((w) => w.inicio < s + 0.7 && w.fin > s + 0.3)));
  const bordes = [{ inicio: 0, fin: 0 }, ...palabras, { inicio: db.length, fin: db.length }];
  return bordes.slice(1).flatMap((w, i) => {
    const pausa = { inicio: bordes[i]!.fin, fin: w.inicio };
    const dentro = db.slice(Math.ceil(pausa.inicio), Math.floor(pausa.fin));
    return dentro.length && mediana(dentro) >= hablando - 8 ? [pausa] : [];
  });
}

export interface OpcionesDirector {
  ritmo: keyof typeof RITMOS;
  /** Lo que no se quiere. */
  sin: readonly Parte[];
  /** Volumen de cada segundo del audio de la voz. */
  db: readonly number[];
  /** Los textos grandes entienden español; en otro idioma no se ponen. */
  idioma: string;
}

export function dirigir(original: Proyecto, o: OpcionesDirector): { p: Proyecto; hecho: HechoDirector } {
  const r = RITMOS[o.ritmo];
  const aplicar = (q: Proyecto, eds: Edicion[]) => eds.reduce(aplicarEdicion, q);
  const antes = duracionEscenas(original);

  const palabras = palabrasEnLinea(original);
  const tomas = detectarTomas(palabras).filter((t) => t.segura);
  let p = aplicar(original, [
    ...quitarTomas(original, palabras, tomas),
    { tipo: "quitarMuletillas" },
    { tipo: "quitarSilencios", umbral: r.umbral, dejar: r.dejar },
  ]);

  const suenan = pausasConSonido(Object.values(original.escenas).flatMap((e) => e.palabras).sort((a, b) => a.inicio - b.inicio), o.db);
  for (const e of Object.values(p.escenas)) {
    e.recortes = e.recortes.filter((x) => x.motivo !== "silencio" || !suenan.some((s) => x.inicio < s.fin && x.fin > s.inicio));
  }

  const acercar = o.sin.includes("acercamientos") ? [] : escenasEnLinea(p).filter((_, i) => i % 2 === 1);
  p = aplicar(p, acercar.map((e) => ({ tipo: "efectosVisual", escena: e.escena.id, movimiento: { desde: ACERCADO, hasta: ACERCADO } })));

  const libreDesde = Math.max(0.5, ...p.textos.map((t) => t.inicio + t.duracion + 0.3));
  const destacados = o.sin.includes("destacados") || !o.idioma.startsWith("es") ? []
    : elegirDestacados(palabrasEnLinea(p), { cada: r.cada, desde: libreDesde, hasta: duracionEscenas(p) });
  p = aplicar(p, destacados.map((d, i) => ({ tipo: "agregarTexto", texto: { id: `${ID_DESTACADO}${i + 1}`, ...d, estilo: "rotulo", posicion: "arriba" } })));

  const hecho: HechoDirector = {
    ritmo: o.ritmo, tomas: tomas.length, segundos: Math.max(0, antes - duracionEscenas(p)),
    destacados: destacados.length, acercamientos: acercar.length, sonidos: 0, sinEntender: suenan.map((s) => s.inicio),
  };
  return { p: validarProyecto(p), hecho };
}

/** Lo que la persona quitó por completo de una edición automática. */
export function partesQuitadas(p: Proyecto): Parte[] {
  const h = hechoDe(p);
  if (!h) return [];
  const quedan: Record<Parte, boolean> = {
    destacados: p.textos.some((t) => t.id.startsWith(ID_DESTACADO)),
    acercamientos: p.pistas.some((x) => x.id === "visual" && x.clips.some((c) => c.movimiento)),
    sonidos: p.pistas.some((x) => x.id === "efectos-auto" && x.clips.length > 0),
  };
  return PARTES.filter((x) => h[x] > 0 && !quedan[x]);
}

/** Lo que conviene traer apagado: lo que se quitó en al menos dos de los últimos videos. */
export const partesQueSobran = (ultimos: Proyecto[]): Parte[] =>
  PARTES.filter((x) => ultimos.filter((p) => partesQuitadas(p).includes(x)).length >= 2);
