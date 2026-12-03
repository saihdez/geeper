/**
 * Cifras de cada video publicado: cómo se guardan, cómo se mezclan las que da la red con las que anota
 * la persona, y la misma cuenta de rendimiento que usa la consola Dimerso (`rendimiento` del contrato).
 * Funciones puras: no tocan la base ni la red.
 */
import { rendimiento, type EstadisticasPublicacion, type Rendimiento } from "../consola-dimerso/campanas";

export const CAMPOS_CIFRAS = ["vistas", "meGusta", "comentarios", "compartidos"] as const;
export type CampoCifra = (typeof CAMPOS_CIFRAS)[number];

/** Lo que devuelve un lector de red por video: null = la red no lo da (o no con este permiso). */
export type Cifras = Record<CampoCifra, number | null>;

/** Las columnas de Publicacion que guardan las cifras. */
export interface FilaCifras extends Cifras {
  estadisticasFuente: string | null;
  estadisticasMedidas: Date | null;
}

const MAX = 1_000_000_000;

/** Entero entre 0 y 1e9, o null si no es un número usable. Acepta los textos de YouTube («1234»). */
export function cifra(x: unknown): number | null {
  const n = typeof x === "string" && /^\d+$/.test(x.trim()) ? Number(x) : typeof x === "number" ? x : Number.NaN;
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(MAX, Math.floor(n));
}

export const sinCifras = (): Cifras => ({ vistas: null, meGusta: null, comentarios: null, compartidos: null });

/**
 * Lo que leyó la red sobre lo guardado: cada cifra que da la red gana para ese campo; las que no da
 * conservan lo anotado a mano. Si la red dio al menos una, la fuente pasa a «red». Si no dio ninguna,
 * devuelve null (nada que guardar).
 */
export function mezclarDeRed(actual: FilaCifras, red: Cifras, ahora: Date): FilaCifras | null {
  const dio = CAMPOS_CIFRAS.filter((k) => red[k] !== null);
  if (!dio.length) return null;
  const out: FilaCifras = { ...actual, estadisticasFuente: "red", estadisticasMedidas: ahora };
  for (const k of dio) out[k] = red[k];
  return out;
}

/** Lo que anota la persona: reemplaza las cuatro cifras tal como vienen y la fuente queda «manual». */
export function anotarAMano(nuevas: Cifras, ahora: Date): FilaCifras {
  const out = { ...sinCifras(), estadisticasFuente: "manual", estadisticasMedidas: ahora } as FilaCifras;
  for (const k of CAMPOS_CIFRAS) out[k] = cifra(nuevas[k]);
  return out;
}

/** Las cifras guardadas en el formato del contrato, o null si nunca se midió ni anotó nada. */
export function estadisticasDe(f: FilaCifras): EstadisticasPublicacion | null {
  if (!f.estadisticasMedidas || CAMPOS_CIFRAS.every((k) => f[k] === null)) return null;
  return {
    vistas: cifra(f.vistas),
    meGusta: cifra(f.meGusta),
    comentarios: cifra(f.comentarios),
    compartidos: cifra(f.compartidos),
    fuente: f.estadisticasFuente === "red" ? "red" : "manual",
    medidas: f.estadisticasMedidas.toISOString(),
  };
}

export { rendimiento, type Rendimiento };

/** Lo que necesita el ranking de cada video (lo arma quien lee de la base). */
export interface VideoMedido {
  id: string;
  titulo: string;
  red: string;
  /** ISO, o null si todavía no salió. */
  publicada: string | null;
  estadisticas: EstadisticasPublicacion | null;
  producto: string | null;
  /** Idea de la campaña de la que salió el video, si está a mano. */
  concepto?: { nombre: string; gancho: string } | null;
  url?: string | null;
}

export interface VideoConRendimiento extends VideoMedido {
  r: Rendimiento;
}

/**
 * De mejor a peor por vistas por día. Los que tienen pocos datos van al final (entre ellos también por
 * vistas por día), así nunca se comparan de igual a igual con los que ya tienen suficientes.
 */
export function ordenar<T extends VideoMedido>(videos: T[], ahora: Date): (T & { r: Rendimiento })[] {
  const vpd = (v: { r: Rendimiento }) => v.r.vistasPorDia ?? -1;
  return videos
    .map((v) => ({ ...v, r: rendimiento({ publicada: v.publicada, estadisticas: v.estadisticas }, ahora) }))
    .sort((a, b) => Number(a.r.pocosDatos) - Number(b.r.pocosDatos) || vpd(b) - vpd(a) || a.titulo.localeCompare(b.titulo));
}

export const ORDEN_REDES = ["youtube", "tiktok", "instagram", "facebook"] as const;

/** «Cómo les fue»: cada red con sus videos ordenados. Las redes sin videos no aparecen. */
export function porRed<T extends VideoMedido>(videos: T[], ahora: Date): { red: string; videos: (T & { r: Rendimiento })[] }[] {
  return ORDEN_REDES.map((red) => ({ red, videos: ordenar(videos.filter((v) => v.red === red), ahora) })).filter((g) => g.videos.length > 0);
}
