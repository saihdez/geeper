/**
 * A qué campaña (y por lo tanto a qué producto de Dimerso) pertenece el video de un proyecto: la
 * campaña que tiene un concepto con ese `proyectoId`. Si hay varias, manda la actualizada más
 * recientemente.
 */
import { DatosCampana, type ProductoDimerso } from "../anuncios/esquema";

export interface Vinculo {
  campana: string;
  producto: ProductoDimerso | null;
  /** El negocio de la campaña («Mi negocio»), si tiene uno. */
  negocioId: string | null;
}

export interface FilaVinculo {
  id: string;
  datos: unknown;
  actualizado: Date;
}

export function vinculosDeProyectos(filas: FilaVinculo[]): Map<string, Vinculo> {
  const out = new Map<string, Vinculo>();
  for (const f of [...filas].sort((a, b) => a.actualizado.getTime() - b.actualizado.getTime())) {
    const d = DatosCampana.safeParse(f.datos);
    if (!d.success) continue;
    for (const c of d.data.conceptos) if (c.proyectoId) out.set(c.proyectoId, { campana: f.id, producto: d.data.brief.productoDimerso, negocioId: d.data.brief.negocioId });
  }
  return out;
}

/** Lee las campañas de la base (son pocas: JSON en una tabla chica). */
export async function vinculosDesdeLaBase(): Promise<Map<string, Vinculo>> {
  const { db } = await import("../db");
  return vinculosDeProyectos(await db.campana.findMany({ select: { id: true, datos: true, actualizado: true } }));
}
