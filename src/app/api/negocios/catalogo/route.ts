import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { leerProductos } from "@/lib/productos-web";

export const dynamic = "force-dynamic";

/** Lo que vende la página (o la tienda entera, con `todo`), para elegir qué se usa. Sólo lee: guarda la pantalla de Marketing. */
export async function POST(req: Request) {
  return manejar(async () => {
    const { url, todo } = z.object({ url: z.string().trim().min(3).max(500), todo: z.boolean().default(false) }).parse(await req.json());
    return json(await leerProductos(url, todo));
  });
}
