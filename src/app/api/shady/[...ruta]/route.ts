import { estadoHarness } from "@/lib/deepseek-harness";
import { configurarHarness } from "@/lib/harness-config";
import { paginaArchify } from "@/lib/shady/pagina-archify";
import { exigirEstaPc } from "@/lib/solo-pc";
import { json, jsonError, manejar } from "@/lib/http";
import { avisoNoEnciende, encenderShady, integradaSinCambios, pedirAShady, reiniciarShady, ShadyApagado } from "@/lib/shady/cliente";
import { VERSION_SHADY } from "@/lib/shady/texto";
import { modelosEnGrupos } from "@/lib/shady/grupos";

export const dynamic = "force-dynamic";

/** Sólo estas rutas del servicio de ShadyAI (scripts/shady/servidor.ts). */
const PERMITIDAS = /^(estado|packs|harness|mapas|mapas\/[A-Za-z0-9._-]{1,80}(\/(diagramas|pendientes))?|catalogo(\/(visto|agregar|quitar|bajar|cancelar|revisar))?|charla|charla\/voto|repos|repos\/(quitar|publicar|pendientes)|programadas|programadas\/[a-z0-9]{6,20}(\/(borrar|probar|visto))?|tareas|tareas\/[a-z0-9]{6,20}(\/(diff|integrar|detener|descartar|borrar|probar|parar-prueba))?)$/;

/** Las páginas de Archify (mapa de un repo o un diagrama): HTML grande, se pasa tal cual. */
const PAGINAS = /^mapas\/[A-Za-z0-9._-]{1,80}(\/diagramas\/[a-z0-9]{8,20})?\/pagina$/;

async function pasar(req: Request, ctx: { params: Promise<{ ruta: string[] }> }) {
  async function estadoActualizado(r: Response) {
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

  return manejar(async () => {
    const ruta = (await ctx.params).ruta.join("/");
    if (ruta === "harness" || ruta === "packs") exigirEstaPc(req);
    if (req.method === "POST" && ruta === "encender") {
      return (await encenderShady()) ? json({ ok: true }) : await jsonError(avisoNoEnciende(), 503);
    }
    if (req.method === "GET" && PAGINAS.test(ruta)) {
      try {
        const r = await pedirAShady(`/${ruta}`, { method: "GET" });
        if (!r.ok || !r.body) return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json" } });
        // Su propio JavaScript corre aislado (origen opaco): no puede usar la sesión ni las API de Geeper.
        const pagina = paginaArchify(r.body, ruta.includes("/diagramas/"));
        return new Response(pagina, { headers: {
          "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff",
          "content-security-policy": "sandbox allow-scripts allow-popups allow-downloads allow-modals",
        } });
      } catch (e) {
        if (e instanceof ShadyApagado) return json({ error: e.message, apagado: true }, 503);
        throw e;
      }
    }
    if (!PERMITIDAS.test(ruta)) return await jsonError("No existe.", 404);
    const consulta = new URL(req.url).search;
    try {
      const cuerpo = req.method === "POST" ? await req.text() : undefined;
      if (req.method === "POST" && /^tareas\/[a-z0-9]+\/borrar$/.test(ruta)) {
        const estado = await pedirAShady("/estado", { method: "GET" });
        if (!estado.ok || ((await estado.json()).version ?? 0) < 49) {
          // El servicio antiguo borra también el registro de publicación. La PR debe
          // pertenecer a esta conversación, aunque otras del mismo repo ya estén publicadas.
          const lista = await pedirAShady("/tareas", { method: "GET" });
          const id = ruta.split("/")[1]!;
          const tarea = lista.ok && (await lista.json()).tareas.find((t: { id: string }) => t.id === id);
          if (!tarea) return json({ error: "No pude comprobar la conversación. Actualiza la lista e inténtalo de nuevo." }, 409);
          if (tarea.estado === "integrada" && !tarea.urlPr && !integradaSinCambios(id, tarea.repo) && !(await ponerAlDia())) {
            return json({ error: "No pude confirmar la publicación de esta tarea. Para conservar sus cambios, publica primero o espera a que ShadyAI se actualice al terminar las tareas activas." }, 409);
          }
        }
      }
      let r = await pedirAShady(`/${ruta}${consulta}`, { method: req.method, body: cuerpo });
      if (ruta === "estado" && r.ok) return await estadoActualizado(r);
      if (r.status === 404 && ruta === "repos/pendientes" && req.method === "GET") {
        if (!(await ponerAlDia())) return json({ error: "Cuando terminen las tareas activas, vuelve a abrir ShadyAI para revisar los cambios pendientes." }, 409);
        r = await pedirAShady(`/${ruta}${consulta}`, { method: "GET" });
      }
      // Un servicio de antes no conoce las rutas nuevas (p. ej. /mapas): se pone al día y se vuelve a pedir.
      if (r.status === 404 && (ruta === "harness" || ruta === "packs" || ruta.startsWith("mapas")) && (await ponerAlDia())) r = await pedirAShady(`/${ruta}${consulta}`, { method: req.method, body: cuerpo });
      if (r.status === 404 && ruta === "harness") {
        // Mientras el servicio anterior trabaja, el proceso local comparte su perfil en Linux.
        if (process.platform !== "linux") return json({ pendiente: true, disponible: false, opciones: {} });
        if (req.method === "POST") configurarHarness(JSON.parse(cuerpo ?? "{}"));
        return json({ ...await estadoHarness(), pendiente: true });
      }
      return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json" } });
    } catch (e) {
      if (e instanceof ShadyApagado) return json({ error: e.message, apagado: true }, 503);
      throw e;
    }
  });
}

/** Reinicia el servicio si es de una versión anterior y no trabaja en nada. true si quedó al día. */
async function ponerAlDia(): Promise<boolean> {
  const r = await pedirAShady("/estado", { method: "GET" });
  if (!r.ok) return false;
  const d = (await r.json()) as { version?: number; trabajando?: boolean };
  if ((d.version ?? 1) >= VERSION_SHADY) return false;
  if (d.trabajando ?? (await algoTrabaja())) return false;
  return reiniciarShady();
}

async function algoTrabaja(): Promise<boolean> {
  const r = await pedirAShady("/tareas", { method: "GET" });
  if (!r.ok) return true;
  const { tareas } = (await r.json()) as { tareas: { estado: string }[] };
  return tareas.some((t) => t.estado === "trabajando");
}

export const GET = pasar;
export const POST = pasar;
