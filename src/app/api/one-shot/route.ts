import { json, manejar } from "@/lib/http";
import { PedidoOneShot, pedirOneShot } from "@/servicios/one-shot";
import { exigirWan2gp } from "@/servicios/video-modelo";

export const dynamic = "force-dynamic";

/** «One-shot»: crea el proyecto y lo pone en la fila. */
export async function POST(req: Request) {
  return manejar(async () => {
    const pedido = PedidoOneShot.parse(await req.json());
    exigirWan2gp();
    const p = await pedirOneShot(pedido);
    return json({ id: p.id }, 201);
  });
}
