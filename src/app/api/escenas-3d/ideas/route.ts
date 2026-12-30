import { negocioDeEstilo } from "@/lib/estilo-negocio";
import { contextoNegocio } from "@/lib/memoria-disco";
import { json, manejar } from "@/lib/http";
import { ideas3d, PedidoIdeas3d } from "@/servicios/ideas-3d";

export const dynamic = "force-dynamic";

/** Ideas para una escena 3D o para lo que dice su personaje, o lo escrito, mejorado. No crea nada. */
export async function POST(req: Request) {
  return manejar(async () => {
    const { usarDatos, ...pedido } = PedidoIdeas3d.parse(await req.json());
    return json({ textos: await ideas3d(pedido, usarDatos ? contextoNegocio(await negocioDeEstilo(undefined), "temas") : null, { signal: req.signal }) });
  });
}
