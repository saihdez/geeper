import { json, manejar } from "@/lib/http";
import { conNegocio } from "@/lib/pertenencia";
import { crearElemento, ElementoNuevo, listarElementos } from "@/servicios/elementos";

export const dynamic = "force-dynamic";

/** Las personas, productos y lugares guardados; los avatares también. */
export async function GET() {
  return manejar(async () => json({ elementos: conNegocio(await listarElementos(), (e) => (e.id.startsWith("av_") ? `avatares:${e.id.slice(3)}` : `elementos:${e.id}`)) }));
}

export async function POST(req: Request) {
  return manejar(async () => json({ elemento: await crearElemento(ElementoNuevo.parse(await req.json())) }, 201));
}
