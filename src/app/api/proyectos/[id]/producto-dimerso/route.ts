import { json, manejar } from "@/lib/http";
import { vinculosDesdeLaBase } from "@/lib/consola-dimerso/producto";

export const dynamic = "force-dynamic";

/** El producto de Dimerso que se propone al publicar: el de la campaña de este video, si es de una. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const v = (await vinculosDesdeLaBase()).get((await ctx.params).id);
    return json({ producto: v?.producto ?? null, deCampana: Boolean(v), negocioId: v?.negocioId ?? null });
  });
}
