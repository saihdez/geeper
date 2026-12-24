import { json, manejar } from "@/lib/http";
import { armarPaso, entenderPedido, manoPorId, PedidoManos } from "@/lib/manos";
import { catalogoManos, hacerMano, revisarEnvio } from "../manos-servidor";

export const dynamic = "force-dynamic";

/** «hacer» con archivos llega como formulario: `pedido` (JSON) y un `archivo:<clave>` por cada archivo elegido. */
async function leerPedido(req: Request): Promise<{ pedido: unknown; archivos: Record<string, File> }> {
  if (!(req.headers.get("content-type") ?? "").includes("multipart/form-data")) return { pedido: await req.json(), archivos: {} };
  const fd = await req.formData();
  const archivos: Record<string, File> = {};
  for (const [k, v] of fd.entries()) if (k.startsWith("archivo:") && v instanceof File && v.size > 0) archivos[k.slice("archivo:".length)] = v;
  return { pedido: JSON.parse(String(fd.get("pedido") ?? "{}")), archivos };
}

/**
 * Las manos del asistente (src/lib/manos.ts):
 * - `entender`: reconoce sin IA uno o varios pasos en lo que escribió la persona («crea un video sobre X y publícalo»).
 * - `armar`: rehace un paso con los datos que completó la persona (para mostrar el resumen y lo que falta).
 * - `hacer`: hace un paso, sólo después del «sí» de la persona en el chat (con los archivos que eligió).
 */
export async function POST(req: Request) {
  return manejar(async () => {
    const { pedido, archivos } = await leerPedido(req);
    const d = PedidoManos.parse(pedido);
    if (d.accion === "revisarEnvio") return json(await revisarEnvio(d.datos, d.proyecto));
    if (d.accion === "hacer") return json(await hacerMano(d.mano, d.datos, d.proyecto ?? null, archivos));
    const c = await catalogoManos();
    if (d.accion === "armar") {
      const m = manoPorId(d.mano);
      if (!m) throw new Error("No sé hacer eso todavía.");
      return json({ paso: armarPaso(m, d.datos, c) });
    }
    return json({ pasos: entenderPedido(d.texto, c, { hayVideo: !!d.proyecto }) });
  });
}
