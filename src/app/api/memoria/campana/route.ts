import { json, manejar } from "@/lib/http";
import { afirmacionesDesde, hoyIso, vigentes } from "@/lib/memoria";
import { memoriaDe, negocioDeMarca } from "@/lib/memoria-disco";

export const dynamic = "force-dynamic";

/** Para rellenar una campaña con lo del negocio de esa marca. Las afirmaciones van SIN aprobar; no guarda nada. */
export async function GET(req: Request) {
  return manejar(async () => {
    const negocio = negocioDeMarca(new URL(req.url).searchParams.get("marca") ?? "");
    if (!negocio) return json({ nombre: null });
    const m = memoriaDe(negocio.id);
    const hoy = hoyIso();
    const audiencia = (m.diferencia?.aQuien ?? "").slice(0, 500);
    const oferta = vigentes(m.datos, hoy).filter((d) => d.tipo === "oferta").map((d) => d.texto).join(". ").slice(0, 500);
    const afirmaciones = afirmacionesDesde([], m, hoy);
    const hay = audiencia || oferta || afirmaciones.length;
    return json({ nombre: hay ? negocio.nombre : null, audiencia, oferta, afirmaciones });
  });
}
