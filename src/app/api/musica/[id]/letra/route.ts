import { json, manejar } from "@/lib/http";
import { exigirEstaPc } from "@/lib/solo-pc";
import { letraDe } from "@/servicios/musica";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    exigirEstaPc(req);
    const { id } = await ctx.params;
    return json({ letra: await letraDe(decodeURIComponent(id)) });
  });
}
