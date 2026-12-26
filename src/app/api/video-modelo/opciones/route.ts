import { json, manejar } from "@/lib/http";
import { exigirWan2gp, PedidoModelo, pedirOpciones } from "@/servicios/video-modelo";

export const dynamic = "force-dynamic";

/** Pone en la fila los retratos para elegir a la persona del video. */
export async function POST(req: Request) {
  return manejar(async () => {
    const pedido = PedidoModelo.parse(await req.json());
    exigirWan2gp();
    return json(await pedirOpciones(pedido), 201);
  });
}
