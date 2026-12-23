import { json, jsonError, manejar } from "@/lib/http";
import { pedirAShady, ShadyApagado } from "@/servicios/shady/cliente";

export const dynamic = "force-dynamic";

const PIEZAS = new Set(["atlas3d.js", "atlas3d.css", "three.min.js"]);

/**
 * El visor 3D de los mapas de código, tal como viene en el Archify instalado (lo entrega el servicio de ShadyAI).
 * Va fuera de /api porque lo pide la página aislada de Archify, que tiene origen opaco.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ pieza: string }> }) {
  return manejar(async () => {
    const { pieza } = await ctx.params;
    if (!PIEZAS.has(pieza)) return await jsonError("No existe.", 404);
    try {
      const r = await pedirAShady(`/visor-archify/${pieza}`, { method: "GET" });
      if (!r.ok || !r.body) return await jsonError("No encuentro el visor 3D.", 404);
      return new Response(r.body, { headers: {
        "content-type": r.headers.get("content-type") ?? "application/octet-stream",
        "cache-control": "no-store", "x-content-type-options": "nosniff",
      } });
    } catch (e) {
      if (e instanceof ShadyApagado) return json({ error: e.message, apagado: true }, 503);
      throw e;
    }
  });
}
