import { json, jsonError, manejar } from "@/lib/http";
import { encenderShady, pedirAShady, reiniciarShady, ShadyApagado } from "@/lib/shady/cliente";
import { VERSION_SHADY } from "@/lib/shady/texto";
import { modelosEnGrupos } from "@/lib/shady/grupos";

export const dynamic = "force-dynamic";

/** Sólo estas rutas del servicio de ShadyAI (scripts/shady/servidor.ts). */
const PERMITIDAS = /^(estado|catalogo(\/(visto|agregar|quitar))?|charla|charla\/voto|repos|repos\/quitar|programadas|programadas\/[a-z0-9]{6,20}(\/(borrar|probar|visto))?|tareas|tareas\/[a-z0-9]{6,20}(\/(diff|integrar|detener|descartar|borrar|probar|parar-prueba))?)$/;

async function pasar(req: Request, ctx: { params: Promise<{ ruta: string[] }> }) {
  return manejar(async () => {
    const ruta = (await ctx.params).ruta.join("/");
    if (req.method === "POST" && ruta === "encender") {
      return (await encenderShady()) ? json({ ok: true }) : await jsonError("No pude encender ShadyAI en Linux. Revisa ~/.local/share/shady/servicio.log.", 503);
    }
    if (!PERMITIDAS.test(ruta)) return await jsonError("No existe.", 404);
    const consulta = new URL(req.url).search;
    try {
      const cuerpo = req.method === "POST" ? await req.text() : undefined;
      let r = await pedirAShady(`/${ruta}${consulta}`, { method: req.method, body: cuerpo });
      if (ruta === "estado" && r.ok) {
        let d = (await r.json()) as { version?: number; trabajando?: boolean; nube?: boolean; modelos?: { id: string; nombre: string; grupo?: string }[] };
        // Corre un servicio de antes (no conoce, por ejemplo, la lista de repos): se reinicia con el código de ahora.
        // Los de antes de la versión 2 no dicen si algo trabaja: se mira la lista de tareas.
        const viejo = (d.version ?? 1) < VERSION_SHADY;
        const ocupado = d.trabajando ?? (viejo && (await algoTrabaja()));
        if (viejo && !ocupado && (await reiniciarShady())) {
          r = await pedirAShady("/estado", { method: "GET" });
          if (r.ok) d = (await r.json()) as typeof d;
        }
        return json({ ...d, modelos: modelosEnGrupos(!!d.nube, d.modelos ?? []) });
      }
      return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json" } });
    } catch (e) {
      if (e instanceof ShadyApagado) return json({ error: e.message, apagado: true }, 503);
      throw e;
    }
  });
}

async function algoTrabaja(): Promise<boolean> {
  const r = await pedirAShady("/tareas", { method: "GET" });
  if (!r.ok) return true;
  const { tareas } = (await r.json()) as { tareas: { estado: string }[] };
  return tareas.some((t) => t.estado === "trabajando");
}

export const GET = pasar;
export const POST = pasar;
