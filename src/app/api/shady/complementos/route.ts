import { json, manejar } from "@/lib/http";
import { complementos, skillsCortas } from "@/servicios/shady/complementos";
import { conLimpieza } from "@/servicios/shady/limpiar";
import { resumenReposo } from "@/servicios/shady/reposo";

export const dynamic = "force-dynamic";

/**
 * Skills y conectores que pueden usar Claude Code y Codex (sólo nombres y estado). Con `?solo=skills`, sólo
 * las skills y al momento: lo usa el autocompletado de «/» (no espera a revisar los conectores).
 */
export async function GET(req: Request) {
  return manejar(async () => {
    if (new URL(req.url).searchParams.get("solo") === "skills") return json({ skills: skillsCortas() });
    return json({ ...conLimpieza(await complementos()), reposo: resumenReposo() });
  });
}
