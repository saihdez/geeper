import { PedidoGrabacion } from "@/lib/grabacion-pedido";
import { json, manejar } from "@/lib/http";
import { guardarSubido } from "@/lib/subidos";
import { partesAprendidas } from "@/servicios/grabacion";
import { crearGrabacion } from "@/servicios/servicios";

export const dynamic = "force-dynamic";

/** Lo que conviene traer apagado, por lo que la persona quitó en sus últimas grabaciones. */
export async function GET() {
  return manejar(async () => json({ sobran: await partesAprendidas() }));
}

/** «Tu grabación, editada sola»: el cuerpo es el video tal cual (en flujo) y lo demás va en la URL. */
export async function POST(req: Request) {
  return manejar(async () => {
    const q = new URL(req.url).searchParams;
    const pedido = PedidoGrabacion.parse({ ...Object.fromEntries(q), sin: q.getAll("sin") });
    const archivo = await guardarSubido(req, q.get("nombre") ?? "", { maxGb: 10, muyGrande: "La grabación pasa de 10 GB: súbela en «Clips», que elige las mejores partes." });
    const proyecto = await crearGrabacion(pedido, archivo);
    return json({ proyecto }, 201);
  });
}
