import { manejar } from "@/lib/http";
import { leerReferencia } from "@/servicios/webs/disco";

export const dynamic = "force-dynamic";

/** Una foto de la web de la que se partió (screenshot-1440.png o screenshot-390.png). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string; nombre: string }> }) {
  return manejar(async () => {
    const { id, nombre } = await ctx.params;
    const datos = await leerReferencia(id, nombre);
    return new Response(new Uint8Array(datos), {
      headers: { "content-type": "image/png", "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" },
    });
  });
}
