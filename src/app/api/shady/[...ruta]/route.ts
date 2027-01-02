import { estadoHarness } from "@/servicios/deepseek-harness";
import { configurarHarness } from "@/servicios/harness-config";
import { paginaArchify } from "@/servicios/shady/pagina-archify";
import { exigirEstaPc } from "@/lib/solo-pc";
import { json, jsonError, manejar } from "@/lib/http";
import { avisoNoEnciende, encenderShady, integradaSinCambios, pedirAShady, reiniciarShady, ShadyApagado } from "@/servicios/shady/cliente";
import { VERSION_SHADY } from "@/servicios/shady/texto";
import { cerrarEnGithub, sePuedeCerrar } from "@/servicios/shady/cerrar-pr";
import { PedidoLote, type PrTarea } from "@/servicios/shady/prs";
import { modelosEnGrupos } from "@/servicios/shady/grupos";

export const dynamic = "force-dynamic";

/** Sólo estas rutas del servicio de ShadyAI (scripts/shady/servidor.ts). */
const PERMITIDAS = /^(estado|packs|harness|mapas|mapas\/[A-Za-z0-9._-]{1,80}(\/(diagramas|pendientes))?|seguridad(\/[A-Za-z0-9._-]{1,80}(\/decision)?|\/@skills(\/visto)?)?|aprendido(\/[a-f0-9]{8}\/(si|no|sigue|editar))?|catalogo(\/(visto|agregar|quitar|bajar|cancelar|revisar))?|charla|charla\/voto|repos|repos\/(quitar|publicar|pendientes)|prs|prs\/lote(\/(detener|quitar|cuantos|seguir))?|prs\/[a-z0-9]{6,20}\/(aprobar|pedir|arreglar|integrar|cerrar|comprobar)|programadas|programadas\/[a-z0-9]{6,20}(\/(borrar|probar|visto))?|tareas|tareas\/[a-z0-9]{6,20}(\/(diff|integrar|detener|descartar|borrar|probar|parar-prueba))?)$/;

/** Las páginas de Archify (mapa de un repo o un diagrama): HTML grande, se pasa tal cual. */
const PAGINAS = /^mapas\/[A-Za-z0-9._-]{1,80}(\/diagramas\/[a-z0-9]{8,20})?\/pagina$/;

type DatosEstado = { version?: number; trabajando?: boolean; nube?: boolean; modelos?: { id: string; nombre: string; grupo?: string }[] };

async function estadoActualizado(r: Response) {
  let d = (await r.json()) as DatosEstado;
  // Corre un servicio de antes (no conoce, por ejemplo, la lista de repos): se reinicia con el código de ahora.
  // Los de antes de la versión 2 no dicen si algo trabaja: se mira la lista de tareas.
  const viejo = (d.version ?? 1) < VERSION_SHADY;
  const ocupado = d.trabajando ?? (viejo && (await algoTrabaja()));
  if (viejo && !ocupado && (await reiniciarShady())) {
    r = await pedirAShady("/estado", { method: "GET" });
    if (r.ok) d = (await r.json()) as DatosEstado;
  }
  return json({ ...d, modelos: modelosEnGrupos(!!d.nube, d.modelos ?? []) });
}

/** Si el servicio está apagado, se dice así (503 con `apagado`) en vez de un error genérico. */
async function conServicio(hacer: () => Promise<Response>): Promise<Response> {
  try {
    return await hacer();
  } catch (e) {
    if (e instanceof ShadyApagado) return json({ error: e.message, apagado: true }, 503);
    throw e;
  }
}

const respuestaJson = async (r: Response) => new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json" } });

/** Una página de Archify, aislada: su propio JavaScript corre con origen opaco y no puede usar la sesión ni las API de Geeper. */
async function pasarPagina(ruta: string): Promise<Response> {
  const r = await pedirAShady(`/${ruta}`, { method: "GET" });
  if (!r.ok || !r.body) return respuestaJson(r);
  const pagina = paginaArchify(r.body, ruta.includes("/diagramas/"));
  return new Response(pagina, { headers: {
    "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff",
    "content-security-policy": "sandbox allow-scripts allow-popups allow-downloads allow-modals",
  } });
}

/**
 * El servicio anterior a la versión 49 borra también el registro de publicación. La PR debe pertenecer a esta
 * conversación, aunque otras del mismo repo ya estén publicadas; si no se puede confirmar, se frena con un aviso.
 */
async function frenoAlBorrar(ruta: string): Promise<Response | null> {
  const estado = await pedirAShady("/estado", { method: "GET" });
  if (estado.ok && ((await estado.json()).version ?? 0) >= 49) return null;
  const lista = await pedirAShady("/tareas", { method: "GET" });
  const id = ruta.split("/")[1]!;
  const tarea = lista.ok && (await lista.json()).tareas.find((t: { id: string }) => t.id === id);
  if (!tarea) return json({ error: "No pude comprobar la conversación. Actualiza la lista e inténtalo de nuevo." }, 409);
  if (tarea.estado !== "integrada" || tarea.urlPr || integradaSinCambios(id, tarea.repo) || (await ponerAlDia())) return null;
  return json({ error: "No pude confirmar la publicación de esta tarea. Para conservar sus cambios, publica primero o espera a que ShadyAI se actualice al terminar las tareas activas." }, 409);
}

/** Mientras el servicio anterior trabaja, el proceso local comparte su perfil en Linux. */
async function harnessLocal(metodo: string, cuerpo: string | undefined): Promise<Response> {
  if (process.platform !== "linux") return json({ pendiente: true, disponible: false, opciones: {} });
  if (metodo === "POST") configurarHarness(JSON.parse(cuerpo ?? "{}"));
  return json({ ...await estadoHarness(), pendiente: true });
}

/** Rutas nuevas que un servicio de antes no conoce: si responde 404, se pone al día y se vuelve a pedir. */
const rutaNueva = (ruta: string) => ruta === "harness" || ruta === "packs" || ruta === "prs" || ruta === "prs/lote" || ruta.startsWith("mapas") || ruta.startsWith("seguridad") || ruta.startsWith("aprendido");

const SIN_ACTUALIZAR = "ShadyAI se tiene que actualizar para esto y ahora hay una tarea trabajando. Cuando termine, vuelve a intentarlo.";

/** Un servicio anterior a la versión `desde` (la que aprendió lo que se pide) que sigue trabajando y no se puede poner al día ahora. */
async function viejoYOcupado(desde = VERSION_SHADY): Promise<boolean> {
  const r = await pedirAShady("/estado", { method: "GET" });
  return r.ok && (((await r.json()) as DatosEstado).version ?? 1) < desde && !(await ponerAlDia());
}

type TareaDePr = { id: string; estado: string; pr?: PrTarea };
/**
 * Cerrar PR con un servicio de antes de la versión 63, que no sabe: con una fila larga puede pasar horas sin actualizarse.
 * Geeper los cierra en GitHub y le pide que los deje de seguir, que es lo mismo que hace el servicio de ahora.
 */
async function cerrarSinServicio(ruta: string, cuerpo: string | undefined): Promise<Response | null> {
  const id = /^prs\/([a-z0-9]+)\/cerrar$/.exec(ruta)?.[1];
  const lote = !id && ruta === "prs/lote" ? PedidoLote.safeParse(JSON.parse(cuerpo || "{}")).data : undefined;
  if (process.platform === "win32" || (!id && lote?.modo !== "cerrar") || !(await viejoYOcupado(63))) return null;
  const lista = await pedirAShady("/tareas", { method: "GET" });
  if (!lista.ok) return respuestaJson(lista);
  const { tareas } = (await lista.json()) as { tareas: TareaDePr[] };
  const elegidas = tareas.filter((t) => sePuedeCerrar(t) && (id ? t.id === id : lote!.prs.some((p) => p.producto === t.pr!.producto && p.numero === t.pr!.numero)));
  if (id && !elegidas.length) return json({ error: "Este PR cambió mientras tanto. Vuelve a abrirlo desde el tablero." }, 409);
  for (const t of elegidas) {
    await cerrarEnGithub(t.pr!);
    const r = await pedirAShady(`/tareas/${t.id}/descartar`, { method: "POST", body: "{}" });
    if (!r.ok) return respuestaJson(r);
  }
  return id ? json({ ...elegidas[0], estado: "descartada" }) : pedirAShady("/prs/lote", { method: "GET" }).then(respuestaJson);
}

/** Lo que se revisa antes de mandar una acción a un servicio que puede ser de antes; null: se manda. */
async function antesDePasar(ruta: string, cuerpo: string | undefined): Promise<Response | null> {
  const previo = (/^tareas\/[a-z0-9]+\/borrar$/.test(ruta) && (await frenoAlBorrar(ruta))) || (await cerrarSinServicio(ruta, cuerpo));
  if (previo) return previo;
  if (ruta.startsWith("prs") && cuerpo && /"con"\s*:\s*"(opus|astra)"/.test(cuerpo) && (await viejoYOcupado(67))) return json({ error: SIN_ACTUALIZAR }, 409);
  // Un servicio de antes las tomaría por un pedido de PR mal escrito.
  if (/^prs\/lote\/(cuantos|seguir)$/.test(ruta) && (await viejoYOcupado(65))) return json({ error: SIN_ACTUALIZAR }, 409);
  return null;
}

/** El servicio respondió 404 aun después de intentar ponerlo al día. */
async function noLaConoce(r: Response, metodo: string, ruta: string, cuerpo: string | undefined): Promise<Response> {
  if (ruta === "prs" || ruta === "prs/lote" || ruta === "seguridad" || ruta === "aprendido") return json({ error: SIN_ACTUALIZAR }, 409);
  if (ruta === "harness") return harnessLocal(metodo, cuerpo);
  // Una acción que un servicio de antes no conoce: se dice eso, no «No existe.».
  if (metodo === "POST" && (await r.clone().text()).includes('"No existe."') && (await viejoYOcupado())) return json({ error: SIN_ACTUALIZAR }, 409);
  return respuestaJson(r);
}

async function pasarAlServicio(req: Request, ruta: string): Promise<Response> {
  const consulta = new URL(req.url).search;
  const cuerpo = req.method === "POST" ? await req.text() : undefined;
  const antes = req.method === "POST" ? await antesDePasar(ruta, cuerpo) : null;
  if (antes) return antes;
  const otraVez = (method: string) => pedirAShady(`/${ruta}${consulta}`, { method, body: method === "POST" ? cuerpo : undefined });
  // Si la persona cancela o cierra, la charla se corta y suelta la tarjeta.
  let r = await pedirAShady(`/${ruta}${consulta}`, { method: req.method, body: cuerpo, ...(ruta === "charla" ? { signal: req.signal } : {}) });
  if (ruta === "estado" && r.ok) return await estadoActualizado(r);
  if (r.status !== 404) return respuestaJson(r);
  if (ruta === "repos/pendientes" && req.method === "GET") {
    if (!(await ponerAlDia())) return json({ error: "Cuando terminen las tareas activas, vuelve a abrir ShadyAI para revisar los cambios pendientes." }, 409);
    r = await otraVez("GET");
  }
  // Un servicio de antes no conoce las rutas nuevas (p. ej. /mapas): se pone al día y se vuelve a pedir.
  if (r.status === 404 && rutaNueva(ruta) && (await ponerAlDia())) r = await otraVez(req.method);
  return r.status === 404 ? noLaConoce(r, req.method, ruta, cuerpo) : respuestaJson(r);
}

async function pasar(req: Request, ctx: { params: Promise<{ ruta: string[] }> }) {
  return manejar(async () => {
    const ruta = (await ctx.params).ruta.join("/");
    if (ruta === "harness" || ruta === "packs" || ruta.startsWith("prs")) exigirEstaPc(req);
    if (req.method === "POST" && ruta === "encender") {
      return (await encenderShady()) ? json({ ok: true }) : await jsonError(avisoNoEnciende(), 503);
    }
    if (req.method === "GET" && PAGINAS.test(ruta)) return conServicio(() => pasarPagina(ruta));
    if (!PERMITIDAS.test(ruta)) return await jsonError("No existe.", 404);
    return conServicio(() => pasarAlServicio(req, ruta));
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
