import { manejar } from "@/lib/http";
import { leerMedio } from "@/servicios/webs/disco";

export const dynamic = "force-dynamic";

/** Una imagen de la web, para el editor. Un SVG abierto aparte no puede ejecutar nada. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string; nombre: string }> }) {
  return manejar(async () => {
    const { id, nombre } = await ctx.params;
    const { datos, mime } = await leerMedio(id, nombre);
    return new Response(new Uint8Array(datos), {
      headers: {
        "content-type": mime,
        "cache-control": "private, max-age=60",
        "x-content-type-options": "nosniff",
        "content-security-policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'",
      },
    });
  });
}
