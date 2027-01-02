import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { guardarMarketing, leerMarketing, negociosConMarketing } from "@/lib/marketing/disco";
import { leerNegocios } from "@/lib/perfil-disco";

export const dynamic = "force-dynamic";

/**
 * El marketing de los negocios. `?negocio=<id>`: ese negocio y su marketing; sin él, todos (para elegir el
 * negocio de una campaña, el calendario y los reportes). Sólo lee.
 */
export async function GET(req: Request) {
  return manejar(async () => {
    const id = new URL(req.url).searchParams.get("negocio");
    if (!id) return json({ negocios: negociosConMarketing() });
    const negocio = leerNegocios().negocios.find((n) => n.id === id);
    if (!negocio) return json({ error: "Ese negocio ya no existe." }, 404);
    return json({ negocio, marketing: leerMarketing(id) });
  });
}

/** Guarda el marketing completo de un negocio (lo que no se mande vuelve a su valor por defecto). */
export async function PUT(req: Request) {
  return manejar(async () => {
    const { negocio, marketing } = z.object({ negocio: z.string().min(1), marketing: z.unknown() }).parse(await req.json());
    return json({ marketing: guardarMarketing(negocio, marketing) });
  });
}
