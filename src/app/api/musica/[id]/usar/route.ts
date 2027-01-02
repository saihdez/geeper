import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { exigirEstaPc } from "@/lib/solo-pc";
import { usarEnVideo } from "@/servicios/musica";

export const dynamic = "force-dynamic";

/** «Usar en mi video»: queda como una versión nueva del proyecto, así que se puede volver atrás. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    exigirEstaPc(req);
    const { id } = await ctx.params;
    const { proyecto } = z.object({ proyecto: z.string().min(1).max(60) }).parse(await req.json());
    return json(await usarEnVideo(decodeURIComponent(id), proyecto));
  });
}
