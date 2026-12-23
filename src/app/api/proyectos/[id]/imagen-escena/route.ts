import { z } from "zod";
import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { PedidoImagenEscena } from "@/servicios/imagen-escena";
import { revisarWan2gp } from "@/lib/instalar-wan2gp";

export const dynamic = "force-dynamic";

const TEXTO_FALTA = "Para crear imágenes con IA falta instalar Wan2GP: Sistema → «Wan2GP (animar escenas)» → «Instalar con un clic».";

/** Si se puede dibujar (Wan2GP instalado) y las imágenes que se están haciendo o que fallaron hace poco. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const w = revisarWan2gp();
    const hace = new Date(Date.now() - 30 * 60_000);
    const trabajos = await db.trabajo.findMany({
      where: { proyectoId: id, tipo: "escena.imagen", OR: [{ estado: { in: ["pendiente", "corriendo"] } }, { estado: "fallido", creado: { gt: hace } }] },
      orderBy: { creado: "desc" },
      select: { id: true, estado: true, etapa: true, progreso: true, error: true, payload: true },
    });
    return json({
      falta: w.falta ? TEXTO_FALTA : null,
      trabajos: trabajos.map((t) => ({ id: t.id, estado: t.estado, etapa: t.etapa, progreso: t.progreso, error: t.estado === "fallido" ? (t.error ?? "").split("\n")[0]!.slice(0, 300) : null, escena: (t.payload as { escena?: string }).escena ?? null })),
    });
  });
}

const Pedido = z.object({ escena: z.string().min(1), pedido: PedidoImagenEscena });

/** Encola la imagen de una escena (trabajo `escena.imagen`, usa toda la GPU). */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const d = Pedido.parse(await req.json());
    const fila = await db.proyecto.findUniqueOrThrow({ where: { id } });
    if (fila.versionActual < 1) throw new Error("El video todavía no está armado.");
    if (revisarWan2gp().falta) throw new Error(TEXTO_FALTA);
    const activos = await db.trabajo.findMany({ where: { proyectoId: id, tipo: "escena.imagen", estado: { in: ["pendiente", "corriendo"] } }, select: { payload: true } });
    if (activos.some((t) => (t.payload as { escena?: string }).escena === d.escena)) throw new Error("Ya se está haciendo una imagen para esta escena: espera a que termine.");
    const t = await encolar(id, "escena.imagen", { escena: d.escena, pedido: d.pedido, cadena: [] });
    return json({ trabajo: t.id }, 202);
  });
}
