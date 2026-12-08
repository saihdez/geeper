import { json, manejar } from "@/lib/http";
import { catalogoPh, lugaresDelGrupo } from "@/lib/polyhaven";
import { GRUPOS_LUGAR, type GrupoLugar } from "@/lib/polyhaven-catalogo";

export const dynamic = "force-dynamic";

/** Lugares en 360° de Poly Haven de un grupo (`?grupo=estudio`), para elegir el de una escena 3D. */
export async function GET(req: Request) {
  return manejar(async () => {
    const grupo = new URL(req.url).searchParams.get("grupo") ?? "estudio";
    if (!GRUPOS_LUGAR.some((g) => g.id === grupo)) return json({ error: "Ese grupo de lugares no existe." }, 400);
    const recursos = await catalogoPh("hdris", { signal: req.signal });
    return json({ lugares: lugaresDelGrupo(recursos, grupo as GrupoLugar) });
  });
}
