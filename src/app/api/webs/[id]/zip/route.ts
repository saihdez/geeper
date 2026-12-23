import fs from "node:fs/promises";
import path from "node:path";
import { manejar } from "@/lib/http";
import { dirWeb, leerWeb } from "@/servicios/webs/disco";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    await leerWeb(id);
    const zip = await fs.readFile(path.join(dirWeb(id), "sitio.zip"));
    return new Response(new Uint8Array(zip), {
      headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${id}.zip"`, "cache-control": "no-store" },
    });
  });
}
