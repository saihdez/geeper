import { json, jsonError, manejar } from "@/lib/http";
import { encenderShady, pedirAShady, ShadyApagado } from "@/lib/shady/cliente";
import { modelosEnGrupos } from "@/lib/shady/grupos";

export const dynamic = "force-dynamic";

/** Sólo estas rutas del servicio de ShadyAI (scripts/shady/servidor.ts). */
const PERMITIDAS = /^(estado|charla|repos|repos\/quitar|tareas|tareas\/[a-z0-9]{6,20}(\/(diff|integrar|detener|descartar|borrar|probar|parar-prueba))?)$/;

async function pasar(req: Request, ctx: { params: Promise<{ ruta: string[] }> }) {
  return manejar(async () => {
    const ruta = (await ctx.params).ruta.join("/");
    if (req.method === "POST" && ruta === "encender") {
      return (await encenderShady()) ? json({ ok: true }) : await jsonError("No pude encender ShadyAI en Linux. Revisa ~/.local/share/shady/servicio.log.", 503);
    }
    if (!PERMITIDAS.test(ruta)) return await jsonError("No existe.", 404);
    const consulta = new URL(req.url).search;
    try {
      const r = await pedirAShady(`/${ruta}${consulta}`, { method: req.method, body: req.method === "POST" ? await req.text() : undefined });
      if (ruta === "estado" && r.ok) {
        const d = (await r.json()) as { nube?: boolean; modelos?: { id: string; nombre: string; grupo?: string }[] };
        return json({ ...d, modelos: modelosEnGrupos(!!d.nube, d.modelos ?? []) });
      }
      return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json" } });
    } catch (e) {
      if (e instanceof ShadyApagado) return json({ error: e.message, apagado: true }, 503);
      throw e;
    }
  });
}

export const GET = pasar;
export const POST = pasar;
