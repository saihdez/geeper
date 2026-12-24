import { db } from "@/lib/db";
import { conNegocio } from "@/lib/pertenencia";
import { type Corrida, REINTENTABLES, trabajoPorCorrida } from "@/lib/workflows";

export async function historialWorkflows(corridas: Corrida[], tituloDe = new Map<string, string>()) {
  const trabajos = await db.trabajo.findMany({ where: { tipo: "workflow.correr", estado: { in: ["pendiente", "corriendo"] } }, select: { id: true, estado: true, etapa: true, progreso: true, payload: true } });
  // Para «Volver a intentar» una corrida que falló o se cortó (UX-30): el último trabajo que la corrió.
  const ultimos = await db.trabajo.findMany({ where: { tipo: "workflow.correr", estado: { in: [...REINTENTABLES] } }, orderBy: { creado: "desc" }, take: 100, select: { id: true, estado: true, payload: true } });
  const terminados = trabajoPorCorrida(ultimos);
  // Un trabajo cancelado a propósito no se muestra como un fallo (retoque de UX-30).
  const estadoDe = new Map(ultimos.map((t) => [t.id, t.estado]));
  const ids = new Set(corridas.map(c => c.id));
  return {
    corridas: conNegocio(corridas, (c) => `workflows:${c.id}`).map((c) => ({ ...c, titulo: tituloDe.get(c.workflow) ?? c.titulo, trabajo: terminados[c.id] ?? null, cancelada: c.estado !== "hecha" && estadoDe.get(terminados[c.id] ?? "") === "cancelado" })),
    trabajos: trabajos.filter(t => ids.has((t.payload as { corrida?: string }).corrida ?? "")).map((t) => ({ id: t.id, estado: t.estado, etapa: t.etapa, progreso: t.progreso, corrida: (t.payload as { corrida?: string }).corrida ?? null, workflow: (t.payload as { pedido?: { workflow?: string } }).pedido?.workflow ?? null })),
  };
}
