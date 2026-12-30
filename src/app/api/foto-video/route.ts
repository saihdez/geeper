import { PedidoFotoVideo } from "@/lib/foto-video";
import { json, manejar } from "@/lib/http";
import { pedirFotoVideo } from "@/servicios/foto-video";
import { exigirWan2gp } from "@/servicios/video-modelo";

export const dynamic = "force-dynamic";

/** «Tu foto en video»: crea el proyecto y lo pone en la fila. */
export async function POST(req: Request) {
  return manejar(async () => {
    const pedido = PedidoFotoVideo.parse(await req.json());
    exigirWan2gp();
    return json({ id: (await pedirFotoVideo(pedido)).id }, 201);
  });
}
