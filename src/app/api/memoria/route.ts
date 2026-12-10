import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { AccionMemoria, memoriaVacia } from "@/lib/memoria";
import { accionMemoria, memoriaActiva } from "@/lib/memoria-disco";

export const dynamic = "force-dynamic";

/** Los datos del negocio en uso. */
export async function GET() {
  return manejar(async () => {
    const a = memoriaActiva();
    return json({ negocio: a ? { id: a.negocio.id, nombre: a.negocio.nombre } : null, memoria: a?.memoria ?? memoriaVacia(), roto: a?.roto ?? false });
  });
}

const Pedido = z.object({ negocio: z.string(), cambio: AccionMemoria });

export async function POST(req: Request) {
  return manejar(async () => {
    const d = Pedido.parse(await req.json());
    return json({ memoria: await accionMemoria(d.negocio, d.cambio) });
  });
}
