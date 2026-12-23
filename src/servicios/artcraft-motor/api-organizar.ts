/**
 * Las rutas de carpetas (`/v1/folders/…`) y etiquetas (`/v1/tags/…`) de la biblioteca de ArtCraft, contra lo
 * guardado en esta PC (organizar.ts). Las formas siguen a su interfaz (FoldersApi y TagsApi, 0.41.1), que
 * es la única que las usa.
 */
import type { Dependencias, Pedido, Respuesta } from "./api";
import { ES_TOKEN, type Medio } from "./medios";
import {
  borrarCarpeta,
  borrarEtiqueta,
  type Carpeta,
  cambiarCarpeta,
  crearCarpeta,
  enAlgunaCarpeta,
  ErrorOrganizar,
  type Etiqueta,
  etiquetasDe,
  fijarEtiquetas,
  meterMedios,
  meterSubcarpetas,
  moverMedios,
  type Organizacion,
  ponerEtiquetas,
  renombrarEtiqueta,
  sacarMedios,
  sacarSubcarpetas,
  tokens,
  usos,
  vaciarEtiquetas,
  valoresDeEtiqueta,
} from "./organizar";

const ok = (cuerpo: Record<string, unknown>): Respuesta => ({ estado: 200, cuerpo: { success: true, ...cuerpo } });
const mal = (mensaje: string, estado = 400): Respuesta => ({ estado, cuerpo: { success: false, message: mensaje, error_message: mensaje } });

const DUENO = "user_geeper_local";
const POR_PAGINA = 100;

type ComoArchivo = (m: Medio, base: string) => Record<string, unknown>;

export function crearOrganizar(d: Dependencias, comoArchivo: ComoArchivo) {

  /** Lo que se puede ver de la biblioteca (lo quitado y los archivos de paso, no). */
  async function visibles(): Promise<Map<string, Medio>> {
    const todos = await d.medios.listar();
    return new Map(todos.filter((m) => !m.interno && !m.quitado).map((m) => [m.token, m]));
  }

  const miniatura = (m: Medio, base: string) => {
    const a = comoArchivo(m, base) as { media_links: { cdn_url: string; maybe_thumbnail_template: string | null } };
    return { token: m.token, media_class: m.clase, media_type: m.tipo, cdn_url: a.media_links.cdn_url, maybe_thumbnail_template: a.media_links.maybe_thumbnail_template };
  };

  function comoCarpeta(c: Carpeta, medios: Map<string, Medio>, base: string) {
    const dentro = Object.entries(c.medios)
      .filter(([t]) => medios.has(t))
      .sort((a, b) => b[1].localeCompare(a[1]));
    const portada = c.portada ? medios.get(c.portada) : undefined;
    return {
      token: c.token,
      name: c.nombre,
      owner_user_token: DUENO,
      maybe_parent_folder_token: c.padre ?? null,
      last_media_thumbnails: dentro.slice(0, 4).map(([t]) => miniatura(medios.get(t)!, base)),
      maybe_custom_cover_thumbnail: portada ? miniatura(portada, base) : null,
      maybe_color_code: c.color ?? null,
      has_star: c.estrella,
      is_orphaned: false,
      created_at: c.creado,
      updated_at: c.actualizado,
    };
  }

  const comoEtiqueta = (o: Organizacion, e: Etiqueta) => ({ tag_token: e.token, tag_value: e.valor, tag_value_lowercase: e.valor.toLowerCase(), use_count: usos(o, e.token) });

  const comoItem = (m: Medio, base: string, entro?: string) => ({
    ...comoArchivo(m, base),
    maybe_frame_width: m.ancho ?? null,
    maybe_frame_height: m.alto ?? null,
    ...(entro ? { added_to_folder_at: entro } : {}),
  });

  /** Una página de una lista (cursor numérico, como el resto de la puerta). */
  function pagina<T>(todos: T[], p: Pedido): { items: T[]; maybe_cursor: string | null } {
    const desde = /^\d+$/.test(p.consulta.get("cursor") ?? "") ? Number(p.consulta.get("cursor")) : 0;
    const limite = /^\d+$/.test(p.consulta.get("limit") ?? "") ? Math.min(500, Math.max(1, Number(p.consulta.get("limit")))) : POR_PAGINA;
    const hasta = desde + limite;
    return { items: todos.slice(desde, hasta), maybe_cursor: hasta < todos.length ? String(hasta) : null };
  }

  const cuerpo = (p: Pedido) => (p.json && typeof p.json === "object" ? (p.json as Record<string, unknown>) : {});

  /** Los archivos del pedido que existen (los demás se ignoran, como en su nube). */
  async function mediosDelPedido(p: Pedido): Promise<string[]> {
    const pedidos = tokens(cuerpo(p).media_file_tokens, ES_TOKEN);
    const hay = await Promise.all(pedidos.map(async (t) => ((await d.medios.leer(t)) ? t : null)));
    return hay.filter((t): t is string => t !== null);
  }

  type Manejo = (p: Pedido, ruta: string, metodo: string) => Promise<Respuesta | null>;
  /** El primero que reconoce la ruta responde (o dice que el método no va, con null). */
  const enOrden = (manejos: Manejo[]): Manejo => async (p, ruta, metodo) => {
    for (const m of manejos) {
      const r = await m(p, ruta, metodo);
      if (r) return r;
    }
    return null;
  };

  async function crearCarpetaRuta(p: Pedido, ruta: string, metodo: string): Promise<Respuesta | null> {
    if (metodo !== "POST" || ruta !== "/v1/folders/create") return null;
    const b = cuerpo(p);
    const c = await d.organizar.cambiar((o) => crearCarpeta(o, { nombre: b.name, padre: b.maybe_parent_folder_token, color: b.maybe_color_code }));
    return ok({ folder: comoCarpeta(c, await visibles(), p.base) });
  }

  async function listarCarpetas(p: Pedido, ruta: string, metodo: string): Promise<Respuesta | null> {
    if (metodo !== "GET" || ruta !== "/v1/folders/list_all") return null;
    const [o, medios] = await Promise.all([d.organizar.leer(), visibles()]);
    const todas = Object.values(o.carpetas).sort((a, b) => Number(b.estrella) - Number(a.estrella) || a.nombre.localeCompare(b.nombre, "es"));
    const { items, maybe_cursor } = pagina(todas, p);
    return ok({ folders: items.map((c) => comoCarpeta(c, medios, p.base)), maybe_cursor });
  }

  async function unaCarpeta(p: Pedido, ruta: string, metodo: string): Promise<Respuesta | null> {
    const m = /^\/v1\/folders\/folder\/([^/]+)$/.exec(ruta);
    if (!m) return null;
    const token = m[1]!;
    if (metodo === "DELETE") {
      await d.organizar.cambiar((o) => borrarCarpeta(o, token));
      return ok({});
    }
    if (metodo !== "GET") return null;
    const o = await d.organizar.leer();
    const c = o.carpetas[token];
    return c ? ok({ folder: comoCarpeta(c, await visibles(), p.base) }) : mal("Esa carpeta ya no está.", 404);
  }

  async function cambiarCarpetaRuta(p: Pedido, ruta: string, metodo: string): Promise<Respuesta | null> {
    const m = metodo === "PUT" ? /^\/v1\/folders\/folder\/([^/]+)\/(rename|color_code|star|cover_image)$/.exec(ruta) : null;
    if (!m) return null;
    const [, token, que] = m as unknown as [string, string, string];
    const b = cuerpo(p);
    if (que === "cover_image") {
      const portada = typeof b.maybe_media_file_token === "string" && ES_TOKEN.test(b.maybe_media_file_token) ? b.maybe_media_file_token : null;
      const c = await d.organizar.cambiar((o) => cambiarCarpeta(o, token, { portada }));
      return ok({ maybe_resolved_cover_media_file_token: c.portada ?? null });
    }
    const cambio = que === "rename" ? { nombre: b.new_name } : que === "color_code" ? { color: b.maybe_color_code } : { estrella: b.has_star };
    await d.organizar.cambiar((o) => cambiarCarpeta(o, token, cambio));
    return ok({});
  }

  async function subcarpetas(p: Pedido, ruta: string, metodo: string): Promise<Respuesta | null> {
    const m = /^\/v1\/folders\/subfolders\/([^/]+)(?:\/(bulk_add|bulk_remove))?$/.exec(ruta);
    if (!m) return null;
    const [, token, que] = m;
    const hijas = cuerpo(p).subfolder_tokens;
    if (metodo === "POST" && que === "bulk_add") return ok({ accepted_subfolder_tokens: await d.organizar.cambiar((o) => meterSubcarpetas(o, token!, hijas)) });
    if (metodo === "POST" && que === "bulk_remove") return ok({ removed_count: await d.organizar.cambiar((o) => sacarSubcarpetas(o, token!, hijas)) });
    if (metodo !== "GET" || que) return null;
    const [o, medios] = await Promise.all([d.organizar.leer(), visibles()]);
    if (!o.carpetas[token!]) return mal("Esa carpeta ya no está.", 404);
    const hijasDe = Object.values(o.carpetas).filter((c) => c.padre === token).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
    const { items, maybe_cursor } = pagina(hijasDe, p);
    return ok({ subfolders: items.map((c) => comoCarpeta(c, medios, p.base)), maybe_cursor });
  }

  async function moverMediosRuta(p: Pedido, token: string): Promise<Respuesta> {
    const medios = await mediosDelPedido(p);
    const origen = cuerpo(p).source_folder;
    if (typeof origen !== "string") return mal("Falta la carpeta de donde salen.");
    const r = await d.organizar.cambiar((o) => moverMedios(o, token, origen, medios));
    return ok({ accepted_media_file_tokens: r.aceptados, added_to_destination_count: r.agregados, removed_from_source_count: r.quitados });
  }

  async function mediosDeCarpeta(p: Pedido, token: string): Promise<Respuesta> {
    const [o, medios] = await Promise.all([d.organizar.leer(), visibles()]);
    const c = o.carpetas[token];
    if (!c) return mal("Esa carpeta ya no está.", 404);
    const dentro = Object.entries(c.medios)
      .filter(([t]) => medios.has(t))
      .sort((a, b) => b[1].localeCompare(a[1]));
    const { items, maybe_cursor } = pagina(dentro, p);
    return ok({ media_files: items.map(([t, entro]) => comoItem(medios.get(t)!, p.base, entro)), maybe_cursor });
  }

  async function mediosEnCarpeta(p: Pedido, ruta: string, metodo: string): Promise<Respuesta | null> {
    const m = /^\/v1\/folders\/media_files\/([^/]+)(?:\/(bulk_add|bulk_move|bulk_remove))?$/.exec(ruta);
    if (!m) return null;
    const [, token, que] = m as unknown as [string, string, string | undefined];
    if (metodo === "POST" && que === "bulk_add") {
      const medios = await mediosDelPedido(p);
      return ok({ accepted_media_file_tokens: await d.organizar.cambiar((o) => meterMedios(o, token, medios)) });
    }
    if (metodo === "POST" && que === "bulk_move") return moverMediosRuta(p, token);
    if (metodo === "POST" && que === "bulk_remove") {
      const medios = tokens(cuerpo(p).media_file_tokens, ES_TOKEN);
      return ok({ removed_count: await d.organizar.cambiar((o) => sacarMedios(o, token, medios)) });
    }
    if (metodo !== "GET" || que) return null;
    return mediosDeCarpeta(p, token);
  }

  async function sueltos(p: Pedido, ruta: string, metodo: string): Promise<Respuesta | null> {
    if (metodo !== "GET" || ruta !== "/v1/folders/media_files_without_folder") return null;
    const [o, medios] = await Promise.all([d.organizar.leer(), visibles()]);
    const clase = p.consulta.get("filter_media_class");
    const lista = [...medios.values()].filter((x) => x.origen !== "biblioteca" && (!clase || x.clase === clase) && !enAlgunaCarpeta(o, x.token));
    const { items, maybe_cursor } = pagina(lista, p);
    return ok({ media_files: items.map((x) => comoItem(x, p.base)), maybe_cursor });
  }

  const carpetas = enOrden([crearCarpetaRuta, listarCarpetas, unaCarpeta, cambiarCarpetaRuta, subcarpetas, mediosEnCarpeta, sueltos]);

  async function listarEtiquetas(p: Pedido, ruta: string, metodo: string): Promise<Respuesta | null> {
    if (metodo !== "GET" || ruta !== "/v1/tags/list") return null;
    const o = await d.organizar.leer();
    const todas = Object.values(o.etiquetas)
      .map((e) => comoEtiqueta(o, e))
      .sort((a, b) => b.use_count - a.use_count || a.tag_value.localeCompare(b.tag_value, "es"));
    const { items, maybe_cursor } = pagina(todas, p);
    return ok({ tags: items, maybe_cursor });
  }

  async function renombrarEtiquetaRuta(p: Pedido, ruta: string, metodo: string): Promise<Respuesta | null> {
    const m = metodo === "PUT" ? /^\/v1\/tags\/rename\/([^/]+)$/.exec(ruta) : null;
    if (!m) return null;
    const token = m[1]!;
    const valor = cuerpo(p).new_tag_value;
    const r = await d.organizar.cambiar((o) => comoEtiqueta(o, renombrarEtiqueta(o, token, valor)));
    return ok({ tag: r });
  }

  async function borrarEtiquetaRuta(_p: Pedido, ruta: string, metodo: string): Promise<Respuesta | null> {
    const m = metodo === "DELETE" ? /^\/v1\/tags\/(tag_[^/]+)$/.exec(ruta) : null;
    if (!m) return null;
    const token = m[1]!;
    return ok({ removed_link_count: await d.organizar.cambiar((o) => borrarEtiqueta(o, token)) });
  }

  async function etiquetarEnBloque(p: Pedido, ruta: string, metodo: string): Promise<Respuesta | null> {
    if (metodo !== "POST" || (ruta !== "/v1/tags/bulk_add" && ruta !== "/v1/tags/bulk_set")) return null;
    const medios = await mediosDelPedido(p);
    const valores = valoresDeEtiqueta(cuerpo(p).maybe_tags_list);
    const fijar = ruta.endsWith("bulk_set");
    const r = await d.organizar.cambiar((o) => {
      let quitadas = 0;
      for (const t of medios) {
        if (fijar) quitadas += fijarEtiquetas(o, t, valores).quitadas;
        else ponerEtiquetas(o, t, valores);
      }
      const usadas = valores.map((v) => Object.values(o.etiquetas).find((e) => e.valor.toLowerCase() === v.toLowerCase())).filter((e): e is Etiqueta => !!e);
      return { tags: usadas.map((e) => comoEtiqueta(o, e)), quitadas };
    });
    return ok({ accepted_media_file_tokens: medios, tags: r.tags, ...(fijar ? { removed_count: r.quitadas } : {}) });
  }

  async function cambiarEtiquetasDeMedio(p: Pedido, que: string, medio: string): Promise<Respuesta> {
    const valores = valoresDeEtiqueta(cuerpo(p).maybe_tags_list);
    if (que === "add") return ok({ tags: await d.organizar.cambiar((o) => ponerEtiquetas(o, medio, valores).map((e) => comoEtiqueta(o, e))) });
    if (que === "set") {
      const r = await d.organizar.cambiar((o) => {
        const f = fijarEtiquetas(o, medio, valores);
        return { tags: f.etiquetas.map((e) => comoEtiqueta(o, e)), removed_count: f.quitadas };
      });
      return ok(r);
    }
    return ok({ removed_count: await d.organizar.cambiar((o) => vaciarEtiquetas(o, medio)) });
  }

  async function etiquetasDeUnMedio(p: Pedido, ruta: string, metodo: string): Promise<Respuesta | null> {
    const m = /^\/v1\/tags\/media_file\/(list|add|set|clear)\/(m_[a-f0-9]{32})$/.exec(ruta);
    if (!m) return null;
    const [, que, medio] = m as unknown as [string, string, string];
    if (que === "list" && metodo === "GET") {
      const o = await d.organizar.leer();
      return ok({ tags: etiquetasDe(o, medio).map((e) => comoEtiqueta(o, e)) });
    }
    if (metodo !== "POST") return null;
    if (!(await d.medios.leer(medio))) return mal("Ese archivo no está en esta PC.", 404);
    return cambiarEtiquetasDeMedio(p, que, medio);
  }

  async function etiquetasEnBloque(p: Pedido, ruta: string, metodo: string): Promise<Respuesta | null> {
    if (metodo !== "POST" || ruta !== "/v1/tags/media_files/bulk_list_tags") return null;
    const o = await d.organizar.leer();
    const pedidos = tokens(cuerpo(p).media_file_tokens, ES_TOKEN);
    return ok({ media_files: pedidos.map((t) => ({ media_file_token: t, tags: etiquetasDe(o, t).map((e) => comoEtiqueta(o, e)) })) });
  }

  async function mediosPorEtiqueta(p: Pedido, ruta: string, metodo: string): Promise<Respuesta | null> {
    const m = metodo === "GET" ? /^\/v1\/tags\/media_files\/(list_tagged|list_untagged|with_tag\/(tag_[^/]+))$/.exec(ruta) : null;
    if (!m) return null;
    const [o, medios] = await Promise.all([d.organizar.leer(), visibles()]);
    const conTag = m[2];
    const elegidos = [...medios.values()].filter((x) => {
      if (x.origen === "biblioteca") return false;
      const suyas = o.enMedio[x.token] ?? [];
      return conTag ? suyas.includes(conTag) : m[1] === "list_tagged" ? suyas.length > 0 : suyas.length === 0;
    });
    const { items, maybe_cursor } = pagina(elegidos, p);
    return ok({ media_files: items.map((x) => comoItem(x, p.base)), maybe_cursor });
  }

  const etiquetas = enOrden([listarEtiquetas, renombrarEtiquetaRuta, borrarEtiquetaRuta, etiquetarEnBloque, etiquetasDeUnMedio, etiquetasEnBloque, mediosPorEtiqueta]);

  return async function atender(p: Pedido): Promise<Respuesta | null> {
    const { metodo, ruta } = p;
    const esCarpeta = ruta.startsWith("/v1/folders/");
    if (!esCarpeta && !ruta.startsWith("/v1/tags/")) return null;
    try {
      return (esCarpeta ? await carpetas(p, ruta, metodo) : await etiquetas(p, ruta, metodo)) ?? mal("Eso no está disponible en esta PC.", 404);
    } catch (e) {
      if (e instanceof ErrorOrganizar) return mal(e.message, /ya no está/.test(e.message) ? 404 : 400);
      throw e;
    }
  };
}
