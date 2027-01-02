/**
 * Los videos publicados con sus cifras, leídos de la base: para «Cómo les fue» y para las ideas nuevas
 * (aprendizaje.ts). El producto de cada video sale de la publicación o de la campaña de la que salió,
 * igual que en el resumen de la consola.
 */
import { DatosCampana } from "../anuncios/esquema";
import { COLUMNAS_RESUMEN, resumirPublicacion } from "../consola-dimerso/resumen";
import { vinculosDeProyectos, type FilaVinculo } from "../consola-dimerso/producto";
import { aprendizajeDe, type Aprendizaje } from "./aprendizaje";
import type { VideoMedido } from "./cifras";

/** Hasta cuántos videos publicados se leen (los más recientes). */
const TOPE = 500;

/** La idea (concepto) de campaña que generó cada proyecto: nombre y gancho. */
export function conceptosDeProyectos(filas: FilaVinculo[]): Map<string, { nombre: string; gancho: string }> {
  const out = new Map<string, { nombre: string; gancho: string }>();
  for (const f of [...filas].sort((a, b) => a.actualizado.getTime() - b.actualizado.getTime())) {
    const d = DatosCampana.safeParse(f.datos);
    if (!d.success) continue;
    for (const c of d.data.conceptos) if (c.proyectoId) out.set(c.proyectoId, { nombre: c.nombre, gancho: c.gancho });
  }
  return out;
}

export interface VideoDeLaBase extends VideoMedido {
  proyectoId: string;
  negocioId: string | null;
  cuenta: string;
  idCuenta: string;
}

/** Los videos publicados (los 500 más recientes), con producto, idea de campaña y cifras. */
export async function videosPublicados(ahora = new Date()): Promise<VideoDeLaBase[]> {
  const { db } = await import("../db");
  const [campanas, pubs] = await Promise.all([
    db.campana.findMany({ select: { id: true, datos: true, actualizado: true } }),
    db.publicacion.findMany({
      where: { estado: "publicada" },
      orderBy: { creado: "desc" },
      take: TOPE,
      select: { ...COLUMNAS_RESUMEN, negocioId: true, proyecto: { select: { negocioId: true } }, cuentaId: true, cuenta: { select: { red: true, usuario: true, alias: true } } },
    }),
  ]);
  const vinculos = vinculosDeProyectos(campanas);
  const conceptos = conceptosDeProyectos(campanas);
  const out: VideoDeLaBase[] = [];
  for (const p of pubs) {
    const r = resumirPublicacion(p, vinculos, ahora);
    if (!r) continue;
    out.push({
      id: r.id, titulo: r.titulo, red: r.red, publicada: r.publicada, estadisticas: r.estadisticas, producto: r.producto, url: r.url,
      concepto: conceptos.get(p.proyectoId) ?? null, proyectoId: p.proyectoId, negocioId: p.negocioId ?? p.proyecto?.negocioId ?? null, cuenta: r.cuenta, idCuenta: p.cuentaId,
    });
  }
  return out;
}

/** Para las ideas nuevas: lo que funcionó y lo que no, del mismo producto (y de esas redes si se dan). */
export async function aprendizajeDesdeLaBase(filtro: { producto: string | null; redes?: string[] | null }, ahora = new Date()): Promise<Aprendizaje | null> {
  if (!filtro.producto) return null;
  return aprendizajeDe(await videosPublicados(ahora), filtro, ahora);
}
