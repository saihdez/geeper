import { json, manejar } from "@/lib/http";
import { productosDelUsuario } from "@/servicios/productos";

export const dynamic = "force-dynamic";

/** Los productos de la persona: uno por cada repo en uso (la lista de ShadyAI), con lo que dice su README. */
export async function GET() {
  return manejar(async () => json({ productos: await productosDelUsuario() }));
}
