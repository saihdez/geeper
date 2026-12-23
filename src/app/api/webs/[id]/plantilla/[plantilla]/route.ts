import { manejar } from "@/lib/http";
import { vistaPlantilla } from "@/servicios/webs/disco";

export const dynamic = "force-dynamic";

/** Vista previa de una plantilla de página completa, encerrada como la de la web. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string; plantilla: string }> }) {
  return manejar(async () => {
    const { id, plantilla } = await ctx.params;
    return new Response(await vistaPlantilla(id, plantilla), {
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "content-security-policy": "sandbox allow-scripts",
      },
    });
  });
}
