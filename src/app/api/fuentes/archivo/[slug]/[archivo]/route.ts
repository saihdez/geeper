import fs from "node:fs/promises";
import path from "node:path";
import { dirLetras } from "@/lib/catalogo-fuentes";
import { jsonError, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Un archivo TTF de una letra instalada. */
export async function GET(_req: Request, ctx: { params: Promise<{ slug: string; archivo: string }> }) {
  return manejar(async () => {
    const { slug, archivo } = await ctx.params;
    if (!/^[a-z0-9-]+$/.test(slug) || !/^[1-9]00i?\.ttf$/.test(archivo)) return await jsonError("No existe", 404);
    const b = await fs.readFile(path.join(dirLetras(), slug, archivo)).catch(() => null);
    if (!b) return await jsonError("No existe", 404);
    return new Response(new Uint8Array(b), { headers: { "content-type": "font/ttf", "cache-control": "private, max-age=86400" } });
  });
}
