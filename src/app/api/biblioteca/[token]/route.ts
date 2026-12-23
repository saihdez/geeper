import { ES_TOKEN, leerMedio, quitarMedio } from "@/servicios/artcraft-motor/medios";
import { servirMedio } from "@/servicios/artcraft-motor/servir";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Una imagen, un video o un audio de la biblioteca (la misma de ArtCraft); `?miniatura` para las listas. */
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const m = ES_TOKEN.test(token) ? await leerMedio(token) : null;
  if (!m || m.clase === "mesh") return new Response("No existe", { status: 404 });
  return servirMedio(req, m);
}

/** La saca de la biblioteca (también de la de ArtCraft). */
export async function DELETE(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  return manejar(async () => {
    const { token } = await ctx.params;
    if (!ES_TOKEN.test(token) || !(await quitarMedio(token))) throw new Error("Eso ya no está en la biblioteca.");
    return json({ ok: true });
  });
}
