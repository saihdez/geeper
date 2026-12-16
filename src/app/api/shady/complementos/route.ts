import { json, manejar } from "@/lib/http";
import { complementos } from "@/lib/shady/complementos";
import { conLimpieza } from "@/lib/shady/limpiar";

export const dynamic = "force-dynamic";

/** Skills y conectores que pueden usar Claude Code y Codex (sólo nombres y estado). */
export async function GET() {
  return manejar(async () => json(conLimpieza(await complementos())));
}
