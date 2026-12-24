import { json, manejar } from "@/lib/http";
import { camposNuevos, crearPedido, listarPedidos } from "@/servicios/invitaciones/formularios";
import { estadoGoogle } from "@/servicios/invitaciones/google";
import { listarInvitaciones } from "@/lib/invitaciones/construir";

export const dynamic = "force-dynamic";

/**
 * Cómo está la conexión con Google y los formularios pedidos. Sin secretos. `nuevas`: preguntas que Geeper
 * sumó después de crear el formulario. Si la invitación se borró, el pedido va sin `slug`.
 */
export async function GET() {
  return manejar(async () => {
    const [pedidos, invitaciones] = await Promise.all([listarPedidos(), listarInvitaciones()]);
    const slugs = new Set(invitaciones.map((i) => i.slug));
    return json({
      google: estadoGoogle(),
      pedidos: pedidos.map((p) => ({ ...p, slug: p.slug && slugs.has(p.slug) ? p.slug : undefined, nuevas: camposNuevos(p).length })),
    });
  });
}

/** Crea un formulario de Google: para los datos de una invitación nueva o, con `{ slug }`, para cambiar una que ya existe. */
export async function POST(req: Request) {
  return manejar(async () => json({ pedido: await crearPedido(await req.json()) }, 201));
}
