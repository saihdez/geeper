import { json, manejar } from "@/lib/http";
import { borrarElemento } from "@/servicios/elementos";

export const dynamic = "force-dynamic";

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    await borrarElemento((await ctx.params).id);
    return json({ ok: true });
  });
}
