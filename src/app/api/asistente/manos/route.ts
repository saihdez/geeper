import { json, manejar } from "@/lib/http";
import { armarPaso, entenderPedido, manoPorId, PedidoManos } from "@/lib/manos";
import { catalogoManos, hacerMano } from "@/lib/manos-servidor";

export const dynamic = "force-dynamic";

/**
 * Las manos del asistente (src/lib/manos.ts):
 * - `entender`: reconoce sin IA uno o varios pasos en lo que escribió la persona («crea un video sobre X y publícalo»).
 * - `armar`: rehace un paso con los datos que completó la persona (para mostrar el resumen y lo que falta).
 * - `hacer`: hace un paso, sólo después del «sí» de la persona en el chat.
 */
export async function POST(req: Request) {
  return manejar(async () => {
    const d = PedidoManos.parse(await req.json());
    if (d.accion === "hacer") return json(await hacerMano(d.mano, d.datos, d.proyecto ?? null));
    const c = await catalogoManos();
    if (d.accion === "armar") {
      const m = manoPorId(d.mano);
      if (!m) throw new Error("No sé hacer eso todavía.");
      return json({ paso: armarPaso(m, d.datos, c) });
    }
    return json({ pasos: entenderPedido(d.texto, c, { hayVideo: !!d.proyecto }) });
  });
}
