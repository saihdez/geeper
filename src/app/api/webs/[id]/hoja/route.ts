import { manejar } from "@/lib/http";
import { hojaEditor } from "@/servicios/webs/disco";

export const dynamic = "force-dynamic";

/** Letras y estilo de la web para el lienzo del editor visual. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const css = await hojaEditor((await ctx.params).id);
    return new Response(css, { headers: { "content-type": "text/css; charset=utf-8", "cache-control": "no-store" } });
  });
}
