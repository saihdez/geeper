/**
 * Los avisos de la campana del encabezado (en todas las secciones): lo que terminó o falló en Trabajos
 * hace poco, lo que sigue en marcha y las apps de Apps que tienen una versión nueva.
 */
export type TipoAviso = "ok" | "error" | "curso" | "nueva";
export interface Aviso { id: string; tipo: TipoAviso; texto: string; fecha: string | null; enlace: string | null }

interface TrabajoAviso { id: string; nombre: string; estado: string; terminado: Date | string | null; error: string | null; proyecto: { id: string; nombre: string } | null }

/** Un trabajo terminado como aviso, o null si no se avisa (función pura). */
export function avisoDeTrabajo(t: TrabajoAviso): Aviso | null {
  const fecha = t.terminado ? new Date(t.terminado).toISOString() : null;
  const de = t.proyecto ? ` de «${t.proyecto.nombre}»` : "";
  const enlace = t.proyecto ? `/proyectos/${t.proyecto.id}` : "/trabajos";
  if (t.estado === "hecho") return { id: `trabajo:${t.id}`, tipo: "ok", texto: `Terminó: ${t.nombre}${de}.`, fecha, enlace };
  if (t.estado === "fallido") return { id: `trabajo:${t.id}`, tipo: "error", texto: `No se pudo: ${t.nombre}${de}.${t.error ? ` ${t.error.slice(0, 140)}` : ""}`, fecha, enlace: "/trabajos" };
  if (t.estado === "interrumpido") return { id: `trabajo:${t.id}`, tipo: "error", texto: `Quedó interrumpido: ${t.nombre}${de}. Lo puedes volver a lanzar desde En marcha.`, fecha, enlace: "/trabajos" };
  return null;
}

/** «0.25.0» es más nueva que «0.24.1» (función pura). */
export function esMasNueva(a: string, b: string): boolean {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  for (let i = 0; i < 3; i++) if ((x![i] ?? 0) !== (y![i] ?? 0)) return (x![i] ?? 0) > (y![i] ?? 0);
  return false;
}
