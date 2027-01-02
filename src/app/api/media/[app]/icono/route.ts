import { iconoApp } from "@/lib/iconos-apps";
import { jsonError, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

/** El ícono oficial de una app de Media (iconos-apps.ts). 404 si no tiene o no se pudo bajar. */
export async function GET(_req: Request, ctx: { params: Promise<{ app: string }> }) {
  return manejar(async () => {
    const png = await iconoApp((await ctx.params).app);
    if (!png) return await jsonError("Esa app no tiene ícono", 404);
    // El ícono cambia sólo si cambia su SHA-256 (y con él la dirección que da /api/media).
    return new Response(new Uint8Array(png), { headers: { "content-type": "image/png", "cache-control": "private, max-age=604800, immutable" } });
  });
}
