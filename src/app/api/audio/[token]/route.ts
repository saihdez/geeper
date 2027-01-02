import { ES_TOKEN, leerMedio, quitarMedio } from "@/servicios/artcraft-motor/medios";
import { servirMedio } from "@/servicios/artcraft-motor/servir";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Sirve un audio de la biblioteca (con Range, para poder adelantar). Sólo audios, sólo por su token. */
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const m = ES_TOKEN.test(token) ? await leerMedio(token) : null;
  if (!m || m.clase !== "audio") return new Response("No existe", { status: 404 });
  return servirMedio(req, m);
}

/** Lo quita de la lista (y de la biblioteca de ArtCraft); el archivo queda, como al quitarlo desde ArtCraft. */
export async function DELETE(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  return manejar(async () => {
    const { token } = await ctx.params;
    const m = ES_TOKEN.test(token) ? await leerMedio(token) : null;
    if (!m || m.clase !== "audio") throw new Error("Ese audio no existe.");
    await quitarMedio(token);
    return json({ ok: true });
  });
}
