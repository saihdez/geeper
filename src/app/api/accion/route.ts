import { PedidoAccion } from "@/lib/accion";
import { json, manejar } from "@/lib/http";
import { revisarWan2gp } from "@/lib/instalar-wan2gp";
import { pedirAccion } from "@/servicios/accion";

export const dynamic = "force-dynamic";

/** «Nuevo → Una escena de acción»: crea el proyecto y lo pone en la fila. */
export async function POST(req: Request) {
  return manejar(async () => {
    const pedido = PedidoAccion.parse(await req.json());
    if (revisarWan2gp().falta) throw new Error("Falta instalar Wan2GP: ve a Sistema y pulsa «Instalar» en «Wan2GP».");
    const p = await pedirAccion(pedido);
    return json({ id: p.id }, 201);
  });
}
