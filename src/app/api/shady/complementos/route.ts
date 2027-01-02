import { json, manejar } from "@/lib/http";
import { pedidoDeEstaPc } from "@/lib/solo-pc";
import { complementos, skillsCortas } from "@/servicios/shady/complementos";
import { conLimpieza } from "@/servicios/shady/limpiar";
import { mantenerReposo, resumenReposo } from "@/servicios/shady/reposo";

export const dynamic = "force-dynamic";

/**
 * Skills y conectores que pueden usar Claude Code y Codex (sólo nombres y estado). Con `?solo=skills`, sólo
 * las skills y al momento: lo usa el autocompletado de «/» (no espera a revisar los conectores).
 */
export async function GET(req: Request) {
  return manejar(async () => {
    if (new URL(req.url).searchParams.get("solo") === "skills") return json({ skills: skillsCortas() });
    // Si los ajustes no se entienden, la pantalla se ve igual; el aviso sale al cambiar algo.
    if (pedidoDeEstaPc(req)) try { mantenerReposo(); } catch (e) { console.warn("[reposo]", e); }
    return json({ ...conLimpieza(await complementos()), reposo: resumenReposo() });
  });
}
