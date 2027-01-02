import { json, manejar } from "@/lib/http";
import { compararConReferencia } from "@/servicios/webs/disco";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Cuánto se parece la web a la original (el paso «Revisar» del replicador de Craft Anything). */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => json({ parecido: await compararConReferencia((await ctx.params).id) }));
}
