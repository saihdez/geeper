import { json, jsonError, manejar } from "@/lib/http";
import { catalogoPh, lugaresDelGrupo } from "@/lib/polyhaven";
import { GRUPOS_LUGAR, type GrupoLugar } from "@/lib/polyhaven-catalogo";

export const dynamic = "force-dynamic";

/** Lugares en 360° de Poly Haven de un grupo (`?grupo=estudio`); con `&fotos=1`, sólo los que traen fotos. */
export async function GET(req: Request) {
  return manejar(async () => {
    const q = new URL(req.url).searchParams;
    const grupo = q.get("grupo") ?? "estudio";
    if (!GRUPOS_LUGAR.some((g) => g.id === grupo)) return await jsonError("Ese grupo de lugares no existe.", 400);
    const recursos = await catalogoPh("hdris", { signal: req.signal });
    return json({ lugares: lugaresDelGrupo(recursos, grupo as GrupoLugar, undefined, q.get("fotos") === "1") });
  });
}
