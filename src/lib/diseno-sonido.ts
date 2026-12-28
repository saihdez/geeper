/**
 * Dónde y cuánto suena un efecto para que parezca hecho por una persona. Reglas de la skill `real-sound`
 * (github.com/Leonxlnx/earshot, MIT; medidas en videos de lanzamiento profesionales): casi ningún corte lleva
 * sonido (sólo los que cambian de idea), lo fuerte de cada sonido cae en lo que se ve, y todo va por debajo de la
 * voz según lo que mide, no con un volumen fijo. Puro: sin disco ni base.
 */
import { z } from "zod";
import type { Proyecto } from "./esquema";
import { duracionEscenas, escenasEnLinea, tramoDe, type EscenaEnLinea } from "./linea-escenas";

/** Pista de los sonidos que Geeper pone solo. */
export const PISTA_AUTO = "efectos-auto";

/** Un sonido de cambio cada tantos segundos, como mucho, y nunca dos cerca. */
const SEGUNDOS_POR_CAMBIO = 15;
const SEPARACION_CAMBIOS = 8;
/** El primer segundo es del gancho. */
const DESDE = 1;
/** Un texto que aparece ya trae su sonido: el cambio de al lado se queda callado. */
const CERCA_DE_TEXTO = 1;

/** ¿Termina una idea? Lo dice la puntuación de lo último que se oye. */
const cierraIdea = (e: EscenaEnLinea) => /[.!?…]["»”)]*$/.test((e.escena.palabras.at(-1)?.texto ?? e.escena.texto).trim());

/** Cuánto pide sonido el paso de una escena a la siguiente: una transición elegida para ese corte, o una idea que termina. */
function peso(antes: EscenaEnLinea, e: EscenaEnLinea): number {
  const t = e.visual.transicion?.tipo ?? "corte";
  return (t === "corte" ? 0 : t === "fundido" ? 1 : 3) + (cierraIdea(antes) ? 2 : 0);
}

/** Los cambios de escena que llevan sonido, en orden. Los demás son cortes secos: ahí manda la música. */
export function cambiosQueSuenan(p: Proyecto): { escena: string; inicio: number }[] {
  const escenas = escenasEnLinea(p);
  const total = duracionEscenas(p);
  const libres = escenas.slice(1).map((e, i) => ({ escena: e.escena.id, inicio: e.inicio, peso: peso(escenas[i]!, e) }))
    .filter((c) => c.peso >= 2 && c.inicio >= DESDE && p.textos.every((t) => Math.abs(t.inicio - c.inicio) >= CERCA_DE_TEXTO));
  const elegidos: typeof libres = [];
  // A igual peso, el más lejos de los ya elegidos y de las puntas: quedan repartidos.
  const lejos = (t: number) => Math.min(t, total - t, ...elegidos.map((x) => Math.abs(x.inicio - t)));
  for (let n = Math.max(1, Math.round(total / SEGUNDOS_POR_CAMBIO)); n > 0; n--) {
    const mejor = libres.filter((c) => elegidos.every((x) => Math.abs(x.inicio - c.inicio) >= SEPARACION_CAMBIOS))
      .sort((a, b) => b.peso - a.peso || lejos(b.inicio) - lejos(a.inicio))[0];
    if (!mejor) break;
    elegidos.push(mejor);
  }
  return elegidos.sort((a, b) => a.inicio - b.inicio).map(({ escena, inicio }) => ({ escena, inicio }));
}

/** Cuánto por debajo de la voz (dB) queda lo más fuerte de cada clase de sonido. */
export const BAJO_LA_VOZ = { cambio: 6, texto: 7, nombrado: 6, fondo: 18, cierre: 6 } as const;
export type ClaseSonido = keyof typeof BAJO_LA_VOZ;

/** Volumen del clip para que el sonido quede en su lugar junto a esta voz (los dos medidos en LUFS). */
export function volumenJunto(clase: ClaseSonido, lufsSonido: number, lufsVoz: number): number {
  const v = 10 ** ((lufsVoz - BAJO_LA_VOZ[clase] - lufsSonido) / 20);
  return Math.round(Math.min(2, Math.max(0.02, v)) * 1000) / 1000;
}

/** A qué está atado un sonido automático. Al editar, el sonido va adonde haya ido eso, y se va si ya no está. */
export const Ancla = z.discriminatedUnion("a", [
  z.object({ a: z.literal("escena"), escena: z.string() }),
  z.object({ a: z.literal("texto"), texto: z.string() }),
  /** Una palabra de la voz: por su lugar y lo que dice, que sigue valiendo si se vuelve a grabar. */
  z.object({ a: z.literal("palabra"), escena: z.string(), n: z.number().int().min(0), dicho: z.string() }),
  /** La tarjeta del final. */
  z.object({ a: z.literal("cierre") }),
]);
export type Ancla = z.infer<typeof Ancla>;

/** Segundo del video en que está ahora lo que ancla el sonido, o null si ya no está. */
export function momentoDe(p: Proyecto, ancla: Ancla): number | null {
  if (ancla.a === "texto") return p.textos.find((t) => t.id === ancla.texto)?.inicio ?? null;
  if (ancla.a === "cierre") return duracionEscenas(p);
  const e = escenasEnLinea(p).find((x) => x.escena.id === ancla.escena);
  if (!e) return null;
  // La que quedó primera ya no es un cambio de escena.
  if (ancla.a === "escena") return e.indice > 0 ? e.inicio : null;
  const palabra = e.escena.palabras[ancla.n];
  if (palabra?.texto !== ancla.dicho) return null;
  const tramo = e.tramos[tramoDe(e.tramos, palabra.inicio)];
  return tramo ? e.inicio + tramo.enEscena + palabra.inicio - tramo.inicio : null;
}

/** La palabra que se oye en ese segundo del video, para atarle un sonido. */
export function anclaDePalabra(p: Proyecto, segundo: number): Ancla | null {
  for (const e of escenasEnLinea(p)) {
    for (const [n, w] of e.escena.palabras.entries()) {
      const ancla: Ancla = { a: "palabra", escena: e.escena.id, n, dicho: w.texto };
      const t = momentoDe(p, ancla);
      if (t !== null && Math.abs(t - segundo) < 0.05) return ancla;
    }
  }
  return null;
}

/** Lo que se guarda en `origen.sonidos`: por clip, su ancla y cuánto después de ella empieza (negativo = antes). */
export const SonidosAuto = z.object({ anclas: z.record(z.string(), z.object({ ancla: Ancla, desfase: z.number() })) });
export type SonidosAuto = z.infer<typeof SonidosAuto>;

/** Pone cada sonido automático donde está ahora lo que lo ancla. Los que la persona quitó no vuelven. */
export function seguirSonidos(p: Proyecto): Proyecto {
  const guardado = SonidosAuto.safeParse(p.origen.sonidos);
  const pista = p.pistas.find((x) => x.id === PISTA_AUTO);
  if (!guardado.success || !pista) return p;
  const { anclas } = guardado.data;
  const clips = pista.clips.flatMap((c) => {
    const dato = anclas[c.id];
    if (!dato) return [c];
    const t = momentoDe(p, dato.ancla);
    return t === null ? [] : [{ ...c, inicio: Math.round(Math.max(0, t + dato.desfase) * 1000) / 1000 }];
  });
  return { ...p, pistas: clips.length ? p.pistas.map((x) => (x === pista ? { ...x, clips } : x)) : p.pistas.filter((x) => x !== pista) };
}
