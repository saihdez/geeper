import { PedidoEnsayo } from "@/lib/accion";
import { json, manejar } from "@/lib/http";
import { planearAccion } from "@/servicios/accion";

export const dynamic = "force-dynamic";

/** El ensayo de una escena de acción: sólo el plan; la maqueta la dibuja el navegador. */
export async function POST(req: Request) {
  return manejar(async () => json({ plan: await planearAccion(PedidoEnsayo.parse(await req.json()), { signal: req.signal }) }));
}
