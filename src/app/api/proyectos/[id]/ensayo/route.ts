import { json, manejar } from "@/lib/http";
import { planDeProyecto } from "@/servicios/accion";

export const dynamic = "force-dynamic";

/** El ensayo de la escena de acción que se está filmando; `ensayo` es null mientras la IA la piensa. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => json({ ensayo: await planDeProyecto((await ctx.params).id) }));
}
