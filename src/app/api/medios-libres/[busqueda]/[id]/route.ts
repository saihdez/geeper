import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { manejar } from "@/lib/http";
import { bajarLibre, medioDe, miniaturaLibre } from "@/servicios/medios-libres";

export const dynamic = "force-dynamic";

/** La miniatura de un resultado o, con `?archivo`, el archivo listo para usar. Sólo lo que salió en una búsqueda. */
export async function GET(req: Request, ctx: { params: Promise<{ busqueda: string; id: string }> }) {
  return manejar(async () => {
    const { busqueda, id } = await ctx.params;
    const cabeceras = { "x-content-type-options": "nosniff", "cache-control": "private, max-age=604800" };
    if (!new URL(req.url).searchParams.has("archivo")) {
      return new Response(new Uint8Array(await miniaturaLibre(busqueda, id)), { headers: { ...cabeceras, "content-type": "image/jpeg" } });
    }
    const m = await medioDe(busqueda, id);
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-libre-"));
    try {
      const datos = await fs.readFile(path.join(dir, await bajarLibre(m, dir, req.signal)));
      return new Response(new Uint8Array(datos), { headers: { ...cabeceras, "content-type": m.tipo === "imagen" ? "image/jpeg" : "audio/ogg" } });
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });
}
