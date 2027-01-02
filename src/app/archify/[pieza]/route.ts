import { readFile } from "node:fs/promises";
import { json, jsonError, manejar } from "@/lib/http";
import { pedirAShady, ShadyApagado } from "@/servicios/shady/cliente";
import { esPiezaVisor, piezaVisor } from "@/servicios/shady/visor-archify";

export const dynamic = "force-dynamic";

const entregar = (cuerpo: BodyInit, tipo: string) => new Response(cuerpo, { headers: {
  "content-type": tipo, "cache-control": "no-store", "x-content-type-options": "nosniff",
} });

/**
 * El visor 3D de los mapas de código, tal como viene en el Archify instalado. Se lee de este equipo; si Archify no
 * está aquí (la app de Windows usa el de Linux), lo entrega el servicio de ShadyAI.
 * Va fuera de /api porque lo pide la página aislada de Archify, que tiene origen opaco.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ pieza: string }> }) {
  return manejar(async () => {
    const { pieza } = await ctx.params;
    if (!esPiezaVisor(pieza)) return await jsonError("No existe.", 404);
    const local = piezaVisor(pieza);
    if (local) return entregar(await readFile(/* turbopackIgnore: true */ local.archivo), local.tipo);
    try {
      const r = await pedirAShady(`/visor-archify/${pieza}`, { method: "GET" });
      if (!r.ok || !r.body) return await jsonError("No encuentro el visor 3D.", 404);
      return entregar(r.body, r.headers.get("content-type") ?? "application/octet-stream");
    } catch (e) {
      if (e instanceof ShadyApagado) return json({ error: e.message, apagado: true }, 503);
      throw e;
    }
  });
}
