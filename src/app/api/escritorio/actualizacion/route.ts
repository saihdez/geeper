import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { pedirAlControl } from "@/lib/actualizar-app";

export const dynamic = "force-dynamic";

/** Estado de la versión nueva de la app de escritorio (Configuración → Actualizaciones). */
export async function GET() {
  return manejar(async () => json(await pedirAlControl()));
}

const Pedido = z.object({ accion: z.enum(["buscar", "instalar", "mover"]) });

/** «Buscar ahora», «Reiniciar y actualizar» o, en macOS, pasar Geeper a Aplicaciones. */
export async function POST(req: Request) {
  return manejar(async () => json(await pedirAlControl(Pedido.parse(await req.json()).accion)));
}
