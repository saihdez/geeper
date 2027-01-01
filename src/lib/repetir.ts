/**
 * «Repetir un pedazo» de la vista en vivo: la persona marca dónde empieza y dónde termina, y ese tramo se
 * repite hasta que lo deja. Idea de «A-B repeat» de Mystify (MIT); la repetición en sí la hace el player de
 * Hyperframes (`range-start`, `range-end` y `loop`). No se guarda en el proyecto.
 */
export type Repetir = { desde: number; hasta: number | null } | null;

/** Un pedazo más corto que esto (s) no se alcanza a oír. */
export const MINIMO_REPETIR = 0.5;

/** Marca el final. Si la persona volvió atrás, el pedazo va de ahí al primer punto; null si es muy corto. */
export function cerrarPedazo(desde: number, ahora: number): { desde: number; hasta: number } | null {
  const [a, b] = ahora < desde ? [ahora, desde] : [desde, ahora];
  return b - a >= MINIMO_REPETIR ? { desde: a, hasta: b } : null;
}

/** Tras un cambio el video puede durar menos: el pedazo se acorta, o se deja si ya no cabe. */
export function pedazoEnDuracion(r: Repetir, duracion: number): Repetir {
  if (!r || !Number.isFinite(duracion) || duracion <= 0) return r;
  if (r.hasta === null) return r.desde < duracion ? r : null;
  const hasta = Math.min(r.hasta, duracion);
  return hasta - r.desde >= MINIMO_REPETIR ? { desde: r.desde, hasta } : null;
}

/** «0:07.5»: el momento del video, con décimas para distinguir pedazos cortos. */
export function momento(s: number): string {
  const d = Math.max(0, Math.round(s * 10));
  return `${Math.floor(d / 600)}:${String(Math.floor((d % 600) / 10)).padStart(2, "0")}.${d % 10}`;
}
