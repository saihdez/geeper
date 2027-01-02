/**
 * ShadyAI → «Esta PC»: crear o seguir una tarea que trabaja directo en la computadora. Sólo desde la PC:
 * la puerta de la web lo rechaza (solo-pc.ts) y aquí se rechaza también lo que no llega por localhost.
 */
import { json, manejar } from "@/lib/http";
import { pedirAShady, ShadyApagado } from "@/servicios/shady/cliente";
import { exigirEstaPc } from "@/lib/solo-pc";

export const dynamic = "force-dynamic";

export async function POST(req: Request, ctx: { params: Promise<{ ruta: string[] }> }) {
  return manejar(async () => {
    exigirEstaPc(req);
    const ruta = (await ctx.params).ruta.join("/");
    if (ruta !== "tareas") return json({ error: "No existe." }, 404);
    try {
      const r = await pedirAShady("/pc/tareas", { method: "POST", body: await req.text() });
      return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json" } });
    } catch (e) {
      if (e instanceof ShadyApagado) return json({ error: e.message, apagado: true }, 503);
      throw e;
    }
  });
}
