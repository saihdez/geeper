import { manejar } from "@/lib/http";
import { vistaPrevia } from "@/servicios/webs/disco";
import { IdEstiloWeb } from "@/lib/webs/esquema";

export const dynamic = "force-dynamic";

/**
 * La web en una sola página para el `iframe`. El `sandbox` va también en la cabecera: abierta en otra
 * pestaña, la página tampoco puede tocar Geeper.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const tema = IdEstiloWeb.safeParse(new URL(req.url).searchParams.get("tema"));
    const html = await vistaPrevia((await ctx.params).id, tema.success ? tema.data : undefined, new URL(req.url).searchParams.get("pagina") ?? "index.html");
    return new Response(html, {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "content-security-policy": "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox",
      },
    });
  });
}
