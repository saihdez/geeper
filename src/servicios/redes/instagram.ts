/**
 * Instagram con «Instagram API with Instagram Login» (cuentas profesionales, sin página de Facebook) o, con la
 * app de Meta de Dimerso, con el «inicio de sesión unificado» (Facebook Login for Business + `config_id`), que
 * es lo único que Meta da a las apps nuevas: la cuenta de Instagram unida a una página, por graph.facebook.com.
 * Reels por subida reanudable: contenedor (`upload_type=resumable`) → rupload → estado → media_publish.
 * Ver docs/PUBLICAR.md §3 y §9. Documentación consultada (nov. 2026):
 * - developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login
 * - developers.facebook.com/docs/instagram-platform/content-publishing
 * - developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/error-codes
 * Estadísticas (revisado 2026-12):
 * - developers.facebook.com/docs/instagram-platform/reference/instagram-media (like_count, comments_count)
 * - developers.facebook.com/docs/instagram-platform/reference/instagram-media/insights (views, likes,
 *   comments, shares; scope instagram_business_manage_insights; `plays` quedó obsoleta en abril de 2025)
 */
import { cifra } from "@/lib/estadisticas/cifras";
import { appDe, credenciales, urlCallback } from "./config";
import { metaPorPuente, pedirPuente } from "./puente";
import { errorDe, formulario, pedir, pedirJson } from "./http";
import { leerOpciones, usuariosDe } from "./opciones";
import { clasificarErrorGraph, crearGraph, cuota, GRAPH_VERSION, subirTramoRupload, textoSesion, uriSubida } from "./meta";
import { registrarSecreto } from "./secretos";
import { ErrorRed, tieneScope, type CifrasRed, type CuentaDescifrada, type CuentaNueva, type PermisoPuente, type Red, type Sesion, type Tokens } from "./tipos";

const GRAPH = `https://graph.instagram.com/${GRAPH_VERSION}`;
const GRAPH_FB = `https://graph.facebook.com/${GRAPH_VERSION}`;
/** manage_insights: vistas y compartidos de cada Reel (PUBLICAR.md §14). */
const SCOPES = ["instagram_business_basic", "instagram_business_content_publish", "instagram_business_manage_insights"];
/**
 * Los permisos con el inicio de sesión unificado (los nombres viejos, sin «business_»). Los trae la configuración
 * de la app; se guardan con la cuenta para saber que se conectó así y que va por graph.facebook.com.
 */
const SCOPES_UNIFICADO = ["instagram_basic", "instagram_content_publish", "instagram_manage_insights", "pages_show_list", "pages_read_engagement", "business_management"];
const MAX_CAPTION = 2200;
const DIA_MS = 24 * 60 * 60_000;
/** Margen al buscar el media ya publicado tras un corte (relojes desfasados). */
const MARGEN_PUBLICANDO_MS = 2 * 60_000;

/** Clasifica los errores de Graph: 190 → auth; límite de publicación → cuota 24 h; límites de llamadas → cuota 1 h. */
export function clasificarErrorInstagram(contexto: string) {
  // Límite de publicaciones de la Content Publishing API (50 en 24 h móviles según content_publishing_limit).
  // Se espera 24 h: la ventana es móvil y el ejecutor no gasta intentos mientras espera.
  return clasificarErrorGraph(contexto, (e, msg) => (e.code === 9 && e.error_subcode === 2207042 ? cuota(msg, DIA_MS) : null));
}

// VERIFICAR: graph.instagram.com acepta el token en `Authorization: Bearer` (así no viaja en la query).
const graphIg = crearGraph(GRAPH, clasificarErrorInstagram);
const graphFb = crearGraph(GRAPH_FB, clasificarErrorInstagram);

/** Si la cuenta se conectó con el inicio de sesión unificado (sus permisos tienen los nombres viejos). */
const unificada = (scopes: string | null | undefined) => !!scopes && tieneScope(scopes, "instagram_content_publish");

/** Cada cuenta va a su Graph: graph.instagram.com (Instagram Login) o graph.facebook.com (unificado). */
function graph<T>(c: { acceso: string; scopes?: string | null }, ruta: string, contexto: string, init?: RequestInit): Promise<T> {
  return (unificada(c.scopes) ? graphFb : graphIg)<T>(c, ruta, contexto, init);
}
const texto = (s: Sesion, k: string) => textoSesion(s, k, "Instagram");

/** "2026-11-18T12:00:00+0000" → Date (Graph manda el huso sin dos puntos). */
function fechaGraph(t: string | undefined): number {
  if (!t) return NaN;
  return Date.parse(t.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
}

type EstadoContenedor = "EXPIRED" | "ERROR" | "FINISHED" | "IN_PROGRESS" | "PUBLISHED";
interface Contenedor {
  status_code?: EstadoContenedor;
  status?: string;
}

const estadoContenedor = (c: CuentaDescifrada, contenedor: string) =>
  graph<Contenedor>(c, `/${contenedor}?fields=status_code,status`, "Estado del contenedor de Instagram");

interface Insights {
  data?: { name?: string; values?: { value?: unknown }[]; total_value?: { value?: unknown } }[];
}

/** Las métricas de insights por nombre (`values[0].value`; `total_value` por si cambia el formato). */
function porNombre(r: Insights): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const m of r.data ?? []) if (m.name) out[m.name] = cifra(m.values?.[0]?.value ?? m.total_value?.value);
  return out;
}

/**
 * Una llamada por Reel (la API no documenta pedir varios a la vez). Con instagram_business_manage_insights:
 * vistas, me gusta, comentarios y compartidos. Sin ese permiso (cuentas conectadas antes) o si insights
 * falla: sólo me gusta y comentarios, que da instagram_business_basic.
 */
export async function estadisticasInstagram(c: CuentaDescifrada, ids: string[]): Promise<Map<string, CifrasRed>> {
  const out = new Map<string, CifrasRed>();
  const conInsights = tieneScope(c.scopes, "instagram_business_manage_insights") || tieneScope(c.scopes, "instagram_manage_insights");
  for (const id of new Set(ids)) {
    const ruta = encodeURIComponent(id);
    try {
      if (conInsights) {
        try {
          const m = porNombre(await graph<Insights>(c, `/${ruta}/insights?metric=views,likes,comments,shares`, "Estadísticas del Reel de Instagram"));
          out.set(id, { vistas: m.views ?? null, meGusta: m.likes ?? null, comentarios: m.comments ?? null, compartidos: m.shares ?? null });
          continue;
        } catch (e) {
          if (e instanceof ErrorRed && e.tipo !== "red") throw e;
          // Un Reel sin insights (muy nuevo o de antes de pasar a cuenta profesional): se leen los campos.
        }
      }
      const f = await graph<{ like_count?: unknown; comments_count?: unknown }>(c, `/${ruta}?fields=like_count,comments_count`, "Me gusta del Reel de Instagram");
      out.set(id, { vistas: null, meGusta: cifra(f.like_count), comentarios: cifra(f.comments_count), compartidos: null });
    } catch (e) {
      if (e instanceof ErrorRed && e.tipo !== "red") throw e;
      // Ese Reel ya no está (borrado): los demás siguen.
    }
  }
  return out;
}

type Permisos = string | string[];
interface Corto {
  user_id?: string | number | null;
  permissions?: Permisos | null;
}
interface Largo {
  access_token: string;
  expires_in?: number | null;
}

/** Canje con la app propia (redes.json): el token corto y el largo (60 días) piden la clave secreta. */
async function canjeDirecto(code: string): Promise<{ d: Corto; largo: Largo }> {
  const { appId, appSecret } = credenciales("instagram");
  const limpio = code.replace(/#_$/, ""); // Instagram agrega "#_" al redirect; no es parte del código.
  const corto = await pedirJson<{ access_token?: string; user_id?: string | number; permissions?: Permisos; data?: { access_token?: string; user_id?: string | number; permissions?: Permisos }[] }>(
    "https://api.instagram.com/oauth/access_token",
    {
      method: "POST",
      body: formulario({ client_id: appId, client_secret: appSecret, grant_type: "authorization_code", redirect_uri: urlCallback("instagram"), code: limpio }),
    },
    "Canje de código de Instagram",
    clasificarErrorInstagram("Canje de código de Instagram"),
  );
  // La doc muestra `{ data: [ {...} ] }`; en la práctica suele llegar plano. Se aceptan los dos.
  const d = corto.data?.[0] ?? corto;
  if (!d.access_token) throw new ErrorRed("red", "Instagram no devolvió el token de acceso");
  registrarSecreto(d.access_token);

  // Token largo (60 días). La API exige el token y el secreto en la query; los errores pasan por tapar.
  const u = new URL("https://graph.instagram.com/access_token");
  u.searchParams.set("grant_type", "ig_exchange_token");
  u.searchParams.set("client_secret", appSecret);
  u.searchParams.set("access_token", d.access_token);
  const largo = await pedirJson<Largo>(u.toString(), {}, "Token largo de Instagram", clasificarErrorInstagram("Token largo de Instagram"));
  registrarSecreto(largo.access_token);
  return { d, largo };
}

/**
 * Por el puente (puente-servidor.ts). El tipo de inicio de sesión se sabe por la respuesta: con el de Instagram
 * trae `corto` y `largo`; con el unificado, el token de usuario de Facebook suelto. No se mira la caché de
 * puente.ts, porque la ruta de vuelta puede tenerla vacía.
 */
type RespPuente = { corto?: Corto; largo?: Largo; access_token?: string };
const canjePorPuente = (puente: PermisoPuente) =>
  pedirPuente<RespPuente>("canje", "instagram", { ...puente }, "Canje de código de Instagram", clasificarErrorInstagram("Canje de código de Instagram"));

interface PaginaConInstagram {
  id: string;
  access_token?: string;
  instagram_business_account?: { id?: string; username?: string; profile_picture_url?: string };
}

/**
 * Inicio de sesión unificado: el puente canjea el código con la app de Facebook (token de usuario largo) y aquí
 * se buscan las cuentas de Instagram unidas a las páginas que la persona eligió. Cada una queda con el token de
 * su página, que no vence mientras el de usuario sea largo (igual que en facebook.ts).
 * VERIFICAR: que Meta deje elegir una cuenta de Instagram sin página en esta pantalla; si pasa, no aparece aquí.
 */
async function cuentasUnificadas(tokenUsuario: string): Promise<CuentaNueva[]> {
  registrarSecreto(tokenUsuario);
  const cuentas: CuentaNueva[] = [];
  const campos = "id,access_token,instagram_business_account{id,username,profile_picture_url}";
  let siguiente: string | undefined = `${GRAPH_FB}/me/accounts?fields=${encodeURIComponent(campos)}&limit=100`;
  for (let vueltas = 0; siguiente && vueltas < 20; vueltas++) {
    const pag: { data?: PaginaConInstagram[]; paging?: { next?: string } } = await pedirJson(
      siguiente,
      { headers: { Authorization: `Bearer ${tokenUsuario}` } },
      "Cuentas de Instagram",
      clasificarErrorInstagram("Cuentas de Instagram"),
    );
    for (const p of pag.data ?? []) {
      const ig = p.instagram_business_account;
      if (!ig?.id || !p.access_token) continue;
      registrarSecreto(p.access_token);
      cuentas.push({
        externoId: ig.id,
        usuario: ig.username ?? ig.id,
        avatarUrl: ig.profile_picture_url ?? null,
        tokens: { acceso: p.access_token, refresco: null, expira: null, scopes: SCOPES_UNIFICADO.join(" "), via: "puente" },
      });
    }
    const n: string | undefined = pag.paging?.next;
    siguiente = n && new URL(n).hostname === "graph.facebook.com" ? n : undefined;
  }
  if (!cuentas.length) {
    throw new ErrorRed(
      "red",
      "No encontré ninguna cuenta de Instagram profesional unida a las páginas que elegiste. Une tu Instagram a una página de Facebook (en Instagram: Configuración → Cuenta → Compartir en otras apps) y vuelve a conectar.",
    );
  }
  return cuentas;
}

const ESPERA_BLOQUEO_MS = 5_000;

/** El Reel que salió de este contenedor, cuando la respuesta de `media_publish` no llegó o mintió. */
async function reelPublicado(c: CuentaDescifrada, s: Sesion): Promise<{ idExterno: string; url?: string }> {
  const desde = typeof s.publicando === "string" ? Date.parse(s.publicando) - MARGEN_PUBLICANDO_MS : NaN;
  const lista = await graph<{ data?: { id: string; permalink?: string; timestamp?: string }[] }>(
    c,
    `/${c.externoId}/media?fields=id,permalink,timestamp&limit=10`,
    "Medios de Instagram",
  );
  const todos = lista.data ?? [];
  // Sin `publicando` (no debería pasar: el ejecutor lo pone) se toma el más reciente.
  const candidatos = Number.isFinite(desde) ? todos.filter((m) => fechaGraph(m.timestamp) >= desde) : todos.slice(0, 1);
  // El más antiguo dentro de la ventana es el nuestro (lo publicado después sería de otra fuente).
  candidatos.sort((a, b) => fechaGraph(a.timestamp) - fechaGraph(b.timestamp));
  const m = candidatos[0];
  if (!m) throw new ErrorRed("red", "El contenedor de Instagram ya figura publicado pero no encuentro el Reel: revísalo en la app antes de reintentar");
  return { idExterno: m.id, url: m.permalink };
}

export const instagram: Red = {
  id: "instagram",
  nombre: "Instagram",
  formatos: ["shorts-9x16", "cuadrado-1x1"],
  // Instagram no tiene publicaciones privadas ni borradores por API: el borrador espera en Geeper.
  privacidades: ["borrador", "publico"],
  borradorEnGeeper: true,
  programar: false,
  pkce: false,
  margenRefresco: 7 * DIA_MS, // los tokens largos duran 60 días

  urlConexion(state) {
    const app = appDe("instagram");
    const meta = app.modo === "puente" ? metaPorPuente() : null;
    if (meta?.instagramUnificado && meta.config) {
      const f = new URL(`https://www.facebook.com/${GRAPH_VERSION}/dialog/oauth`);
      f.searchParams.set("client_id", app.id);
      f.searchParams.set("redirect_uri", app.redirect);
      f.searchParams.set("state", state);
      f.searchParams.set("response_type", "code");
      f.searchParams.set("config_id", meta.config);
      // Como en facebook.ts: vuelve a dejar elegir páginas al conectar otra cuenta.
      f.searchParams.set("auth_type", "rerequest");
      return f.toString();
    }
    const u = new URL("https://www.instagram.com/oauth/authorize");
    u.searchParams.set("client_id", app.id);
    u.searchParams.set("redirect_uri", app.redirect);
    u.searchParams.set("response_type", "code");
    u.searchParams.set("scope", SCOPES.join(","));
    u.searchParams.set("state", state);
    // Pide las credenciales de la cuenta profesional aunque haya una sesión de Instagram abierta.
    u.searchParams.set("force_reauth", "true");
    return u.toString();
  },

  async canjear(code, _verificador, puente) {
    let canje: { d: Corto; largo: Largo };
    if (puente) {
      const r = await canjePorPuente(puente);
      if (r.access_token) return cuentasUnificadas(r.access_token);
      if (!r.largo?.access_token) throw new ErrorRed("red", "Instagram no devolvió el token de acceso");
      registrarSecreto(r.largo.access_token);
      canje = { d: r.corto ?? {}, largo: r.largo };
    } else canje = await canjeDirecto(code);
    const { d, largo } = canje;
    const yo = await graph<{ id?: string; user_id?: string | number; username?: string; profile_picture_url?: string }>(
      { acceso: largo.access_token },
      "/me?fields=user_id,username,profile_picture_url",
      "Perfil de Instagram",
    );
    // `user_id` es el id de la cuenta profesional (el que va en /{id}/media); `id` es el de la app.
    const externoId = String(yo.user_id ?? d.user_id ?? yo.id ?? "");
    if (!externoId) throw new ErrorRed("red", "Instagram no devolvió el id de la cuenta");
    const permisos = Array.isArray(d.permissions) ? d.permissions : (d.permissions ?? SCOPES.join(",")).split(",");
    const cuenta: CuentaNueva = {
      externoId,
      usuario: yo.username ?? externoId,
      avatarUrl: yo.profile_picture_url ?? null,
      tokens: {
        acceso: largo.access_token,
        refresco: null,
        expira: new Date(Date.now() + (largo.expires_in ?? 60 * 24 * 3600) * 1000),
        scopes: permisos.map((p) => p.trim()).filter(Boolean).join(" "),
        via: puente ? "puente" : "propia",
      },
    };
    return [cuenta];
  },

  async refrescar(c): Promise<Tokens> {
    // Con el inicio de sesión unificado se guarda el token de la página, que no vence: si dejó de servir, reconectar.
    if (unificada(c.scopes)) throw new ErrorRed("auth", "El permiso de esta cuenta de Instagram ya no sirve: reconecta la cuenta");
    // Sólo se puede con un token largo vigente de más de 24 h; si ya venció hay que reconectar.
    const u = new URL("https://graph.instagram.com/refresh_access_token");
    u.searchParams.set("grant_type", "ig_refresh_token");
    u.searchParams.set("access_token", c.acceso);
    const r = await pedir(u.toString());
    if (!r.ok) {
      const e = await errorDe(r, "Refresco de token de Instagram", clasificarErrorInstagram("Refresco de token de Instagram"));
      if (e.tipo === "cuota") throw e;
      throw new ErrorRed("auth", `${e.message} · reconecta la cuenta de Instagram`, undefined, e.status);
    }
    const j = (await r.json()) as { access_token: string; expires_in?: number };
    registrarSecreto(j.access_token);
    return { acceso: j.access_token, refresco: null, expira: new Date(Date.now() + (j.expires_in ?? 60 * 24 * 3600) * 1000), scopes: c.scopes };
  },
  // Sin `revocar`: Instagram Login no documenta un endpoint para revocar el token; se quita desde la app.

  tramo: () => Infinity,

  async iniciarSubida(c, archivo, meta) {
    // Todo lo que se sube a Instagram sale público: un borrador nunca debe llegar hasta aquí.
    if (meta.privacidad !== "publico") throw new ErrorRed("red", "Instagram sólo publica en público: este video sigue como borrador en Geeper");
    const o = leerOpciones(meta.opciones);
    const colaboradores = usuariosDe(o.colaboradores).slice(0, 3);
    // La portada no puede quedar después del final del video.
    const portada = Math.min(o.portadaSegundo, Math.max(0, (archivo.duracion ?? o.portadaSegundo) - 0.1));
    const caption = (meta.descripcion.trim() ? `${meta.titulo}\n\n${meta.descripcion}` : meta.titulo).slice(0, MAX_CAPTION);
    // VERIFICAR: la guía de content publishing dice que `upload_type=resumable` es «sólo para apps con
    // Facebook Login for Business»; con Instagram Login no está confirmado. Si falla, la alternativa es
    // `video_url` (un video alojado en una URL pública), que Geeper no tiene.
    const r = await graph<{ id: string; uri?: string }>(c, `/${c.externoId}/media`, "Contenedor de Instagram", {
      method: "POST",
      body: formulario({
        media_type: "REELS",
        upload_type: "resumable",
        caption,
        share_to_feed: String(o.enFeed),
        collaborators: colaboradores.length ? JSON.stringify(colaboradores) : undefined,
        thumb_offset: portada > 0 ? String(Math.round(portada * 1000)) : undefined,
      }),
    });
    if (!r.id) throw new ErrorRed("red", "Instagram no devolvió el id del contenedor");
    return { contenedor: r.id, uri: uriSubida(r.uri, "ig-api-upload", r.id) };
  },

  async bytesRecibidos(c, s, archivo) {
    // La doc no describe un GET de rupload que informe el offset: se mira el contenedor.
    let st: Contenedor;
    try {
      st = await estadoContenedor(c, texto(s, "contenedor"));
    } catch (e) {
      // Contenedor inexistente o vencido (code 24 / 2207008, 2207006): hay que abrir otro.
      if (e instanceof ErrorRed && e.tipo === "red" && (e.status === 400 || e.status === 404)) return null;
      throw e;
    }
    if (st.status_code === "EXPIRED" || st.status_code === "ERROR") return null;
    if (st.status_code === "FINISHED" || st.status_code === "PUBLISHED") return { bytes: archivo.bytes };
    // VERIFICAR: que rupload acepte reenviar desde 0 al mismo contenedor tras un corte a mitad.
    return { bytes: 0 };
  },

  async subirTramo(c, s, archivo, desde, hasta) {
    const uri = uriSubida(s.uri, "ig-api-upload", texto(s, "contenedor"));
    return subirTramoRupload(uri, c.acceso, archivo, desde, hasta, "Subida a Instagram", clasificarErrorInstagram("Subida a Instagram"));
  },

  async consultar(c, s) {
    const st = await estadoContenedor(c, texto(s, "contenedor"));
    switch (st.status_code) {
      case "FINISHED":
      case "PUBLISHED":
        return { listo: true };
      case "ERROR":
        return { listo: false, error: st.status ?? "el contenedor quedó en ERROR" };
      case "EXPIRED":
        return { listo: false, error: "el contenedor venció (no se publicó en 24 h)" };
      default:
        return { listo: false, detalle: st.status_code === "IN_PROGRESS" ? "procesando el video" : (st.status ?? "esperando") };
    }
  },

  async publicar(c, s) {
    const contenedor = texto(s, "contenedor");
    const st = await estadoContenedor(c, contenedor);
    if (st.status_code === "PUBLISHED") {
      // Un corte entre media_publish y el guardado: se busca el Reel ya publicado y no se repite.
      return reelPublicado(c, s);
    }
    if (st.status_code !== "FINISHED") throw new ErrorRed("red", `El contenedor de Instagram no está listo para publicar (${st.status_code ?? "sin estado"})`);
    let r: { id: string };
    try {
      r = await graph<{ id: string }>(c, `/${c.externoId}/media_publish`, "Publicación en Instagram", {
        method: "POST",
        body: formulario({ creation_id: contenedor }),
      });
    } catch (e) {
      // 2207051 («acción bloqueada»): a veces Instagram lo dice y lo publica igual. Se mira antes de darlo por fallido.
      if (!(e instanceof ErrorRed) || !/\b2207051\b/.test(e.message)) throw e;
      await new Promise((ok) => setTimeout(ok, ESPERA_BLOQUEO_MS));
      const despues = await estadoContenedor(c, contenedor).catch(() => null);
      if (despues?.status_code !== "PUBLISHED") throw e;
      return reelPublicado(c, s);
    }
    let url: string | undefined;
    try {
      url = (await graph<{ permalink?: string }>(c, `/${r.id}?fields=permalink`, "Enlace del Reel")).permalink;
    } catch {
      // Ya está publicado: sin el enlace se guarda sólo el id.
    }
    return { idExterno: r.id, url };
  },

  estadisticas: estadisticasInstagram,
  permisoEstadisticas(scopes) {
    return tieneScope(scopes, "instagram_business_manage_insights") || tieneScope(scopes, "instagram_manage_insights") ? null : "Reconecta esta cuenta de Instagram para ver las vistas y las veces que se compartió.";
  },
};
