/**
 * La app «Música»: lo que no depende del servidor ni de la pantalla. El diseño (biblioteca, cola, aleatorio,
 * letras con tiempo, ecualizador) sigue el de Mystify (MIT); el código es propio. Ver docs/DECISIONES.md §158.
 */
import { z } from "zod";

export type OrigenCancion = "libre" | "ia" | "pc";

export interface Cancion {
  /** «libre:<id>», «ia:<token>» o «pc:<huella>»: nunca una ruta. */
  id: string;
  origen: OrigenCancion;
  titulo: string;
  artista: string;
  album: string;
  /** Ánimo de las que vienen con Geeper (clave de ANIMOS). */
  animo: string | null;
  /** 0: todavía no se sabe. */
  segundos: number;
  portada: boolean;
  letra: boolean;
}

export interface ListaMusica { id: string; nombre: string; canciones: string[] }
export interface EstadoMusica { carpetas: string[]; favoritas: string[]; listas: ListaMusica[]; recientes: string[] }
export interface DatosMusica {
  canciones: Cancion[];
  /** Sin la ruta entera: a la persona le basta el nombre. */
  carpetas: { id: string; nombre: string; falta: boolean }[];
  favoritas: string[];
  listas: ListaMusica[];
  recientes: string[];
  /** Canciones de la computadora a las que todavía se les está leyendo el título. */
  leyendo: number;
}

export const ES_ID_CANCION = /^(?:libre:[a-z0-9-]{1,80}|ia:m_[a-f0-9]{32}|pc:[a-f0-9]{20})$/;
const Id = z.string().regex(ES_ID_CANCION);
const IdLista = z.string().regex(/^[a-f0-9]{12}$/);
const Nombre = z.string().trim().min(1, "Ponle un nombre a la lista.").max(80);

export const ESTADO_VACIO: EstadoMusica = { carpetas: [], favoritas: [], listas: [], recientes: [] };
export const EsquemaEstado = z.object({
  carpetas: z.array(z.string()).default([]),
  favoritas: z.array(z.string()).default([]),
  listas: z.array(z.object({ id: IdLista, nombre: z.string(), canciones: z.array(z.string()) })).default([]),
  recientes: z.array(z.string()).default([]),
});

export const Cambio = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("favorita"), cancion: Id, si: z.boolean() }),
  z.object({ tipo: z.literal("crearLista"), nombre: Nombre, canciones: z.array(Id).max(2000).default([]) }),
  z.object({ tipo: z.literal("renombrarLista"), lista: IdLista, nombre: Nombre }),
  z.object({ tipo: z.literal("borrarLista"), lista: IdLista }),
  z.object({ tipo: z.literal("agregar"), lista: IdLista, cancion: Id }),
  z.object({ tipo: z.literal("quitar"), lista: IdLista, cancion: Id }),
  z.object({ tipo: z.literal("sono"), cancion: Id }),
  z.object({ tipo: z.literal("agregarCarpeta"), ruta: z.string().min(1).max(2000) }),
  z.object({ tipo: z.literal("quitarCarpeta"), carpeta: z.string().regex(/^[a-f0-9]{20}$/) }),
]);
export type Cambio = z.infer<typeof Cambio>;
/** Los cambios que no miran el disco (las carpetas las resuelve servicios/musica.ts). */
export type CambioDeListas = Exclude<Cambio, { tipo: "agregarCarpeta" | "quitarCarpeta" }>;

const RECIENTES = 12;
const sin = (l: readonly string[], x: string) => l.filter((y) => y !== x);

/** El estado con el cambio aplicado (función pura). `idNuevo` es el de la lista que se crea. */
export function aplicarCambio<E extends Omit<EstadoMusica, "carpetas">>(e: E, c: CambioDeListas, idNuevo: string): E {
  const enLista = (id: string, f: (l: ListaMusica) => ListaMusica): E => {
    if (!e.listas.some((l) => l.id === id)) throw new Error("Esa lista ya no existe.");
    return { ...e, listas: e.listas.map((l) => (l.id === id ? f(l) : l)) };
  };
  switch (c.tipo) {
    case "favorita": return { ...e, favoritas: c.si ? [c.cancion, ...sin(e.favoritas, c.cancion)] : sin(e.favoritas, c.cancion) };
    case "crearLista": return { ...e, listas: [...e.listas, { id: idNuevo, nombre: c.nombre, canciones: [...new Set(c.canciones)] }] };
    case "renombrarLista": return enLista(c.lista, (l) => ({ ...l, nombre: c.nombre }));
    case "borrarLista": return { ...e, listas: e.listas.filter((l) => l.id !== c.lista) };
    case "agregar": return enLista(c.lista, (l) => ({ ...l, canciones: [...sin(l.canciones, c.cancion), c.cancion] }));
    case "quitar": return enLista(c.lista, (l) => ({ ...l, canciones: sin(l.canciones, c.cancion) }));
    case "sono": return { ...e, recientes: [c.cancion, ...sin(e.recientes, c.cancion)].slice(0, RECIENTES) };
  }
}

const sinAcentos = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
/** Las que tienen todas las palabras buscadas en el título, quien la hace o el disco (función pura). */
export function buscarCanciones<T extends Pick<Cancion, "titulo" | "artista" | "album">>(l: readonly T[], texto: string): T[] {
  const palabras = sinAcentos(texto).split(/\s+/).filter(Boolean);
  return palabras.length ? l.filter((c) => { const t = sinAcentos(`${c.titulo} ${c.artista} ${c.album}`); return palabras.every((p) => t.includes(p)); }) : [...l];
}

export interface Letra { conTiempo: boolean; lineas: { t: number; texto: string }[] }
/**
 * Una letra escrita en LRC («[01:02.50]Hola», con varias marcas por línea y «[offset:…]») o en texto corrido
 * (función pura). Con tiempo, las líneas salen en orden.
 */
export function leerLetra(texto: string): Letra {
  const limpio = texto.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const desfase = Number(/^\[offset:\s*([+-]?\d+)\s*\]/im.exec(limpio)?.[1] ?? 0) / 1000;
  const lineas: Letra["lineas"] = [];
  for (const l of limpio.split("\n")) {
    const marcas = [...l.matchAll(/\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g)];
    if (!marcas.length) continue;
    // También quita las marcas por palabra («<00:12.30>»).
    const t = l.replace(/\[[^\]]*\]|<\d+:[\d.]+>/g, "").trim();
    for (const m of marcas) lineas.push({ t: Math.max(0, Number(m[1]) * 60 + Number(m[2]!.replace(":", ".")) - desfase), texto: t });
  }
  if (lineas.length) return { conTiempo: true, lineas: lineas.sort((a, b) => a.t - b.t) };
  return { conTiempo: false, lineas: limpio.split("\n").filter((l) => !/^\[[a-z]+:.*\]$/i.test(l.trim())).map((l) => ({ t: 0, texto: l.trim() })) };
}

/** La línea que va sonando, o -1 antes de la primera (función pura). */
export function lineaActual(l: Letra, t: number): number {
  let i = -1;
  while (i + 1 < l.lineas.length && l.lineas[i + 1]!.t <= t + 0.15) i++;
  return l.conTiempo ? i : -1;
}

/** Del nombre del archivo, cuando no trae datos: «03 - Artista - Canción» (función pura). */
export function datosDelNombre(archivo: string): { titulo: string; artista: string } {
  const base = archivo.replace(/\.[^.]+$/, "").replace(/_/g, " ").replace(/^\d{1,3}\s*[.-]\s*/, "").trim();
  const [a, ...resto] = base.split(/\s+-\s+/);
  return resto.length ? { artista: a!, titulo: resto.join(" - ") } : { artista: "", titulo: base || archivo };
}

// ---- La cola de lo que suena ----
export type Repetir = "no" | "todas" | "una";
export interface Cola { ids: string[]; /** El orden sin mezclar, para volver a él. */ original: string[]; indice: number; aleatorio: boolean; repetir: Repetir }
export const COLA_VACIA: Cola = { ids: [], original: [], indice: -1, aleatorio: false, repetir: "no" };

function mezclar(ids: readonly string[], azar: () => number): string[] {
  const r = [...ids];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(azar() * (i + 1));
    [r[i], r[j]] = [r[j]!, r[i]!];
  }
  return r;
}

/** Empieza una cola nueva por `id` (o por la primera). Mezclada, la elegida va primero y las demás al azar. */
export function colaNueva(c: Cola, ids: readonly string[], id: string | undefined, azar: () => number = Math.random): Cola {
  const unicos = [...new Set(ids)];
  if (!unicos.length) return c;
  if (!c.aleatorio) return { ...c, ids: unicos, original: unicos, indice: Math.max(0, id ? unicos.indexOf(id) : 0) };
  const primera = id && unicos.includes(id) ? id : unicos[Math.floor(azar() * unicos.length)]!;
  return { ...c, ids: [primera, ...mezclar(sin(unicos, primera), azar)], original: unicos, indice: 0 };
}

/** Mezcla lo que falta, o vuelve al orden de antes, sin cortar la que suena. */
export function alternarAleatorio(c: Cola, azar: () => number = Math.random): Cola {
  const actual = c.ids[c.indice];
  if (c.aleatorio) return { ...c, aleatorio: false, ids: c.original, indice: actual ? c.original.indexOf(actual) : -1 };
  if (!actual) return { ...c, aleatorio: true };
  return { ...c, aleatorio: true, ids: [actual, ...mezclar(sin(c.ids, actual), azar)], indice: 0 };
}

/** La que sigue; null si se acabó. `sola`: terminó por su cuenta (con «repetir una» vuelve a sonar la misma). */
export function siguiente(c: Cola, sola = false): Cola | null {
  if (!c.ids.length) return null;
  if (sola && c.repetir === "una") return c;
  if (c.indice + 1 < c.ids.length) return { ...c, indice: c.indice + 1 };
  return c.repetir === "no" ? null : { ...c, indice: 0 };
}
export function anterior(c: Cola): Cola {
  if (c.indice > 0) return { ...c, indice: c.indice - 1 };
  return c.repetir === "todas" && c.ids.length ? { ...c, indice: c.ids.length - 1 } : c;
}
/** La pone justo después de la que suena; si ya estaba en la cola, la mueve. */
export function ponerDespues(c: Cola, id: string): Cola {
  const actual = c.ids[c.indice];
  if (!actual) return { ...c, ids: [id], original: [id], indice: 0 };
  if (actual === id) return c;
  const meter = (l: string[]) => { const r = sin(l, id); r.splice(r.indexOf(actual) + 1, 0, id); return r; };
  const ids = meter(c.ids);
  return { ...c, ids, original: meter(c.original), indice: ids.indexOf(actual) };
}
export function quitarDeCola(c: Cola, id: string): Cola {
  const actual = c.ids[c.indice];
  if (actual === id) return c;
  const ids = sin(c.ids, id);
  return { ...c, ids, original: sin(c.original, id), indice: actual ? ids.indexOf(actual) : -1 };
}

// ---- Ecualizador ----
/** Centro de cada banda, en Hz. */
export const BANDAS = [60, 150, 400, 1000, 2400, 15000] as const;
export const TOPE_BANDA = 12;
export const AJUSTES_EQ = {
  normal: [0, 0, 0, 0, 0, 0],
  graves: [6, 4, 1, 0, 0, 0],
  voces: [-3, -1, 2, 4, 3, 0],
  agudos: [0, 0, 0, 1, 3, 6],
  suave: [2, 1, 0, -1, -2, -3],
  fiesta: [5, 3, -1, 0, 3, 5],
} as const satisfies Record<string, readonly number[]>;
export type AjusteEq = keyof typeof AJUSTES_EQ;
/** Cuánto bajar antes de los filtros para que subir una banda no distorsione (función pura). */
export const margenEq = (g: readonly number[]) => 10 ** (-Math.max(0, ...g) / 20);

/** Un tono (0-359) fijo para cada texto: el color de una portada dibujada. */
export function tonoDe(texto: string): number {
  let h = 2166136261;
  for (const c of texto) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  return (h >>> 0) % 360;
}
export const minutos = (s: number) => (Number.isFinite(s) && s > 0 ? `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, "0")}` : "0:00");
