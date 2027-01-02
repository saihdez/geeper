/**
 * Los avisos de la campana del encabezado (en todas las secciones): lo que terminó o falló en Trabajos
 * hace poco, lo que sigue en marcha y las apps de Apps que tienen una versión nueva.
 */
export type TipoAviso = "ok" | "error" | "curso" | "nueva";
export interface Aviso { id: string; tipo: TipoAviso; texto: string; fecha: string | null; enlace: string | null }

interface TrabajoAviso { id: string; nombre: string; estado: string; terminado: Date | string | null; error: string | null; proyecto: { id: string; nombre: string } | null }

/** Dice un aviso de trabajo: la clave de «servidor.avisos» y sus datos (el español de abajo es el de esos mensajes). */
export type DecirAviso = (clave: "termino" | "terminoDe" | "fallo" | "falloDe" | "interrumpido" | "interrumpidoDe", datos: { nombre: string; proyecto: string; detalle: string }) => string;

const EN_ESPANOL: DecirAviso = (clave, { nombre, proyecto, detalle }) => ({
  termino: `Terminó: ${nombre}.`,
  terminoDe: `Terminó: ${nombre} de «${proyecto}».`,
  fallo: `No se pudo: ${nombre}.${detalle}`,
  falloDe: `No se pudo: ${nombre} de «${proyecto}».${detalle}`,
  interrumpido: `Quedó interrumpido: ${nombre}. Lo puedes volver a lanzar desde En marcha.`,
  interrumpidoDe: `Quedó interrumpido: ${nombre} de «${proyecto}». Lo puedes volver a lanzar desde En marcha.`,
})[clave];

/**
 * Un trabajo terminado como aviso, o null si no se avisa (función pura). `decir` pone el texto en el idioma de la
 * interfaz; sin él, en español. `detalle` ya viene dicho en ese idioma si se pudo.
 */
export function avisoDeTrabajo(t: TrabajoAviso, decir: DecirAviso = EN_ESPANOL): Aviso | null {
  const fecha = t.terminado ? new Date(t.terminado).toISOString() : null;
  const enlace = t.proyecto ? `/proyectos/${t.proyecto.id}` : "/trabajos";
  const datos = { nombre: t.nombre, proyecto: t.proyecto?.nombre ?? "", detalle: t.error ? ` ${t.error.slice(0, 140)}` : "" };
  const con = (base: "termino" | "fallo" | "interrumpido") => (t.proyecto ? (`${base}De` as const) : base);
  if (t.estado === "hecho") return { id: `trabajo:${t.id}`, tipo: "ok", texto: decir(con("termino"), datos), fecha, enlace };
  if (t.estado === "fallido") return { id: `trabajo:${t.id}`, tipo: "error", texto: decir(con("fallo"), datos), fecha, enlace: "/trabajos" };
  if (t.estado === "interrumpido") return { id: `trabajo:${t.id}`, tipo: "error", texto: decir(con("interrumpido"), datos), fecha, enlace: "/trabajos" };
  return null;
}

/** «0.25.0» es más nueva que «0.24.1» (función pura). */
export function esMasNueva(a: string, b: string): boolean {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  for (let i = 0; i < 3; i++) if ((x![i] ?? 0) !== (y![i] ?? 0)) return (x![i] ?? 0) > (y![i] ?? 0);
  return false;
}
