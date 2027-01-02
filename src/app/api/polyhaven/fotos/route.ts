import { json, jsonError, manejar } from "@/lib/http";
import { fotosDelLugar } from "@/lib/polyhaven";
import { ID_POLYHAVEN } from "@/lib/polyhaven-catalogo";

export const dynamic = "force-dynamic";

/** Las fotos tomadas en un lugar de Poly Haven (`?lugar=abandoned_parking`), para elegir una. */
export async function GET(req: Request) {
  return manejar(async () => {
    const lugar = new URL(req.url).searchParams.get("lugar") ?? "";
    if (!ID_POLYHAVEN.test(lugar)) return await jsonError("Ese lugar no existe.", 400);
    return json({ fotos: await fotosDelLugar(lugar, { signal: req.signal }) });
  });
}
