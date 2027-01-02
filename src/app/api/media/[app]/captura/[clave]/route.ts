import { capturaApp } from "@/lib/ficha-apps";
import { jsonError, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Una captura de pantalla de la app, guardada en la PC la primera vez que se pide. */
export async function GET(_req: Request, ctx: { params: Promise<{ app: string; clave: string }> }) {
  return manejar(async () => {
    const { app, clave } = await ctx.params;
    const c = await capturaApp(app, clave);
    if (!c) return await jsonError("No hay esa captura", 404);
    return new Response(new Uint8Array(c.bytes), { headers: { "content-type": c.tipo, "cache-control": "private, max-age=86400" } });
  });
}
