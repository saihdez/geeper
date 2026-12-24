import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { leerProductos } from "@/lib/productos-web";

export const dynamic = "force-dynamic";

/** Lo que vende la página, para elegir qué pasa al catálogo. Sólo lee: guarda la pantalla de Marketing. */
export async function POST(req: Request) {
  return manejar(async () => {
    const { url } = z.object({ url: z.string().trim().min(3).max(500) }).parse(await req.json());
    return json({ productos: await leerProductos(url) });
  });
}
