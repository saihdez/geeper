import { json, manejar } from "@/lib/http";
import { borrarPedido, leerPedido, pasarAInvitacion, revisarPedido } from "@/servicios/invitaciones/formularios";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  return manejar(async () => json({ pedido: await leerPedido((await ctx.params).id) }));
}

/**
 * Busca la respuesta del cliente y, si hay una nueva, arma la invitación. Con `{ destino: slug }`, pasa la
 * última respuesta a esa invitación (que ya existía) sin perder su diseño.
 */
export async function POST(req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const cuerpo = (await req.json().catch(() => ({}))) as { destino?: unknown };
    if (typeof cuerpo.destino === "string" && cuerpo.destino) return json({ pedido: await pasarAInvitacion(id, cuerpo.destino), nueva: true });
    return json(await revisarPedido(id));
  });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  return manejar(async () => {
    await borrarPedido((await ctx.params).id);
    return json({ ok: true });
  });
}
