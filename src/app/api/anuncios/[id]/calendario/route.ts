import { z } from "zod";
import { marcarEntrada } from "@/servicios/anuncios/servicio";
import { avisarCambioDeCampanas } from "@/servicios/consola-dimerso/enviar";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Marca una sola entrada del calendario como hecha, sin mandar la campaña entera. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { entrada, hecho } = z.object({ entrada: z.string().min(1), hecho: z.boolean() }).parse(await req.json());
    await marcarEntrada((await ctx.params).id, entrada, hecho);
    avisarCambioDeCampanas();
    return json({ ok: true });
  });
}
