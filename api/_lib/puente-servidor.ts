/**
 * El puente de OAuth de Geeper (docs/PUBLICAR.md §7b). Corre en Vercel, en geeper.vercel.app/api/oauth, y guarda
 * las claves secretas de las apps de Dimerso en YouTube, TikTok, Instagram y Facebook. Así cualquiera conecta
 * sus cuentas con el login oficial de la red, sin registrar apps propias.
 *
 * El puente no guarda nada ni ve las cuentas por dentro:
 * - `vuelta/<red>`: la red vuelve aquí con el código. El puente lo sella (AES-256-GCM, 10 min) junto con el
 *   desafío que mandó la PC y rebota al Geeper de esa PC (sólo a localhost o 127.0.0.1).
 * - `canje/<red>`: el Geeper de la PC manda el sobre y la llave cuyo SHA-256 es el desafío. Sólo entonces el
 *   puente canjea el código con la clave secreta y devuelve la respuesta de la red tal cual. Un código
 *   que se filtre del navegador no sirve sin la llave, que nunca salió de la PC.
 * - `refrescar/<red>` y `revocar/<red>`: lo que necesita la clave secreta después (YouTube y TikTok).
 * - `apps`: los id públicos de las apps, para armar la pantalla de la red.
 *
 * Sin dependencias de Geeper (sólo `node:crypto` y `fetch`) y con imports relativos: lo empaqueta Vercel.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const REDES_PUENTE = ["youtube", "tiktok", "instagram", "facebook"] as const;
export type RedPuente = (typeof REDES_PUENTE)[number];
export const esRedPuente = (x: string): x is RedPuente => (REDES_PUENTE as readonly string[]).includes(x);

const GRAPH_VERSION = "v27.0";
const DURACION_SOBRE_MS = 10 * 60_000;
const MAX_CUERPO = 8 * 1024;
const TIMEOUT_MS = 20_000;

// ── El state que viaja por la red ────────────────────────────────────────────────────────────────

/** Dónde vuelve: el host que usó la persona (la cookie de la conexión vive ahí) y su puerto. */
export type HostLocal = "localhost" | "127.0.0.1";

export interface StatePuente {
  puerto: number;
  host: HostLocal;
  /** El state aleatorio de siempre (lo compara la cookie de la PC). */
  aleatorio: string;
  /** base64url(SHA-256(llave)). */
  desafio: string;
}

const B64 = /^[A-Za-z0-9_-]+$/;

export function desafioDe(llave: string): string {
  return createHash("sha256").update(llave).digest("base64url");
}

export function componerState(s: StatePuente): string {
  return ["p1", s.puerto, s.host === "localhost" ? "l" : "i", s.aleatorio, s.desafio].join(".");
}

export function leerState(state: string | null): StatePuente | null {
  if (!state || state.length > 300) return null;
  const [v, p, h, aleatorio, desafio] = state.split(".");
  const puerto = Number(p);
  if (v !== "p1" || !/^\d{2,5}$/.test(p ?? "") || !Number.isInteger(puerto) || puerto < 1024 || puerto > 65535) return null;
  if ((h !== "l" && h !== "i") || !aleatorio || !desafio || !B64.test(aleatorio) || !B64.test(desafio) || desafio.length !== 43) return null;
  return { puerto, host: h === "l" ? "localhost" : "127.0.0.1", aleatorio, desafio };
}

// ── El sobre ─────────────────────────────────────────────────────────────────────────────────────

interface Sobre {
  r: RedPuente;
  c: string;
  d: string;
  e: number;
}

const llaveSobre = (secreto: string) => createHash("sha256").update(`geeper-puente-sobre:${secreto}`).digest();

export function sellarSobre(s: Sobre, secreto: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", llaveSobre(secreto), iv);
  const datos = Buffer.concat([c.update(JSON.stringify(s), "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), datos]).toString("base64url");
}

export function abrirSobre(sobre: string, secreto: string): Sobre | null {
  try {
    const b = Buffer.from(sobre, "base64url");
    if (b.length < 29) return null;
    const d = createDecipheriv("aes-256-gcm", llaveSobre(secreto), b.subarray(0, 12), { authTagLength: 16 });
    d.setAuthTag(b.subarray(12, 28));
    const s = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8")) as Sobre;
    return typeof s.c === "string" && typeof s.d === "string" && typeof s.e === "number" && esRedPuente(s.r) ? s : null;
  } catch {
    return null;
  }
}

function mismo(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

// ── Las apps ─────────────────────────────────────────────────────────────────────────────────────

export interface EntornoPuente {
  PUENTE_SECRETO?: string;
  /** https://geeper.vercel.app (sin barra final): de aquí salen los redirect URIs registrados en cada red. */
  PUENTE_URL?: string;
  GEEPER_YOUTUBE_ID?: string;
  GEEPER_YOUTUBE_SECRETO?: string;
  GEEPER_TIKTOK_ID?: string;
  GEEPER_TIKTOK_SECRETO?: string;
  GEEPER_INSTAGRAM_ID?: string;
  GEEPER_INSTAGRAM_SECRETO?: string;
  GEEPER_FACEBOOK_ID?: string;
  GEEPER_FACEBOOK_SECRETO?: string;
  /** «1» cuando la app de TikTok de Dimerso ya pasó la auditoría de Content Posting (publica en público). */
  GEEPER_TIKTOK_DIRECTA?: string;
  /**
   * El «Identificador de configuración» del inicio de sesión con Facebook para empresas de la app de Meta. Las apps
   * de Meta nuevas sólo dan el «inicio de sesión unificado»: la pantalla se pide con `config_id` (no con `scope`),
   * y sin `GEEPER_INSTAGRAM_ID` Instagram entra con la app de Facebook por esa misma pantalla.
   */
  GEEPER_META_CONFIG?: string;
  /** Redes que ya aprobaron la app para cualquier cuenta, separadas por coma: «youtube,facebook». */
  GEEPER_REDES_APROBADAS?: string;
}

const CLAVES: Record<RedPuente, { id: keyof EntornoPuente; secreto: keyof EntornoPuente }> = {
  youtube: { id: "GEEPER_YOUTUBE_ID", secreto: "GEEPER_YOUTUBE_SECRETO" },
  tiktok: { id: "GEEPER_TIKTOK_ID", secreto: "GEEPER_TIKTOK_SECRETO" },
  instagram: { id: "GEEPER_INSTAGRAM_ID", secreto: "GEEPER_INSTAGRAM_SECRETO" },
  facebook: { id: "GEEPER_FACEBOOK_ID", secreto: "GEEPER_FACEBOOK_SECRETO" },
};

/** Instagram por el inicio de sesión unificado: con la app de Facebook y su configuración, sin app de Instagram aparte. */
export function instagramUnificado(env: EntornoPuente): boolean {
  return !env.GEEPER_INSTAGRAM_ID?.trim() && !!env.GEEPER_META_CONFIG?.trim() && !!env.GEEPER_FACEBOOK_ID?.trim() && !!env.GEEPER_FACEBOOK_SECRETO?.trim();
}

function appDe(red: RedPuente, env: EntornoPuente): { id: string; secreto: string } | null {
  if (red === "instagram" && instagramUnificado(env)) return appDe("facebook", env);
  const id = env[CLAVES[red].id]?.trim();
  const secreto = env[CLAVES[red].secreto]?.trim();
  return id && secreto ? { id, secreto } : null;
}

/** El redirect URI que hay que registrar en cada red para el puente. */
export function vueltaDe(base: string, red: RedPuente): string {
  return `${base.replace(/\/$/, "")}/api/oauth/vuelta/${red}`;
}

// ── Respuestas ───────────────────────────────────────────────────────────────────────────────────

const SIN_CACHE = { "cache-control": "no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff" };

function jsonR(datos: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(datos), { status, headers: { "content-type": "application/json; charset=utf-8", ...SIN_CACHE, ...extra } });
}

/** La respuesta de la red tal cual (estado y cuerpo), para que la PC use sus mismos clasificadores de errores. */
async function reenviar(r: Response): Promise<Response> {
  const texto = await r.text();
  return new Response(texto, { status: r.status, headers: { "content-type": r.headers.get("content-type") ?? "application/json", ...SIN_CACHE } });
}

const form = (d: Record<string, string>) => new URLSearchParams(d);
const pedirRed = (url: string, init: RequestInit = {}) => fetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS) });
/**
 * TikTok sólo acepta el tipo exacto: con el «;charset=UTF-8» que fetch le agrega a un URLSearchParams responde
 * «The request parameters are malformed» (comprobado el 2026-12-22).
 */
const pedirTiktok = (url: string, d: Record<string, string>) => pedirRed(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form(d).toString() });

async function leerCuerpo(req: Request): Promise<Record<string, unknown> | null> {
  const largo = Number(req.headers.get("content-length") ?? "0");
  if (largo > MAX_CUERPO) return null;
  const texto = await req.text();
  if (texto.length > MAX_CUERPO) return null;
  try {
    const j = JSON.parse(texto) as unknown;
    return j && typeof j === "object" && !Array.isArray(j) ? (j as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const texto = (x: unknown, max = 4096) => (typeof x === "string" && x.length > 0 && x.length <= max ? x : null);

// ── Canjes por red ───────────────────────────────────────────────────────────────────────────────

async function canjear(red: RedPuente, code: string, verifier: string | null, app: { id: string; secreto: string }, vuelta: string, unificado = false): Promise<Response> {
  if (red === "youtube") {
    const cuerpo: Record<string, string> = { code, client_id: app.id, client_secret: app.secreto, redirect_uri: vuelta, grant_type: "authorization_code" };
    if (verifier) cuerpo.code_verifier = verifier;
    return reenviar(await pedirRed("https://oauth2.googleapis.com/token", { method: "POST", body: form(cuerpo) }));
  }
  if (red === "tiktok") {
    const cuerpo: Record<string, string> = { client_key: app.id, client_secret: app.secreto, code, grant_type: "authorization_code", redirect_uri: vuelta };
    if (verifier) cuerpo.code_verifier = verifier;
    return reenviar(await pedirTiktok("https://open.tiktokapis.com/v2/oauth/token/", cuerpo));
  }
  if (red === "instagram" && !unificado) {
    const corto = await pedirRed("https://api.instagram.com/oauth/access_token", {
      method: "POST",
      body: form({ client_id: app.id, client_secret: app.secreto, grant_type: "authorization_code", redirect_uri: vuelta, code: code.replace(/#_$/, "") }),
    });
    if (!corto.ok) return reenviar(corto);
    const j = (await corto.json()) as { access_token?: string; user_id?: string | number; permissions?: unknown; data?: { access_token?: string; user_id?: string | number; permissions?: unknown }[] };
    const d = j.data?.[0] ?? j;
    if (!d.access_token) return jsonR({ error: { message: "Instagram no devolvió el token de acceso" } }, 502);
    const u = new URL("https://graph.instagram.com/access_token");
    u.searchParams.set("grant_type", "ig_exchange_token");
    u.searchParams.set("client_secret", app.secreto);
    u.searchParams.set("access_token", d.access_token);
    const largo = await pedirRed(u.toString());
    if (!largo.ok) return reenviar(largo);
    const l = (await largo.json()) as { access_token?: string; expires_in?: number };
    return jsonR({ corto: { user_id: d.user_id ?? null, permissions: d.permissions ?? null }, largo: { access_token: l.access_token, expires_in: l.expires_in ?? null } });
  }
  // Facebook (e Instagram unificado): el token corto y enseguida el largo (los dos piden la clave secreta).
  const graph = `https://graph.facebook.com/${GRAPH_VERSION}/oauth/access_token`;
  const u = new URL(graph);
  u.searchParams.set("client_id", app.id);
  u.searchParams.set("client_secret", app.secreto);
  u.searchParams.set("redirect_uri", vuelta);
  u.searchParams.set("code", code);
  const corto = await pedirRed(u.toString());
  if (!corto.ok) return reenviar(corto);
  const c = (await corto.json()) as { access_token?: string };
  if (!c.access_token) return jsonR({ error: { message: "Facebook no devolvió el token de acceso" } }, 502);
  const l = new URL(graph);
  l.searchParams.set("grant_type", "fb_exchange_token");
  l.searchParams.set("client_id", app.id);
  l.searchParams.set("client_secret", app.secreto);
  l.searchParams.set("fb_exchange_token", c.access_token);
  return reenviar(await pedirRed(l.toString()));
}

// ── El manejador ─────────────────────────────────────────────────────────────────────────────────

function aplicacionesDelPuente(env: EntornoPuente, base: string) {
  const apps = Object.fromEntries(REDES_PUENTE.map((r) => [r, appDe(r, env)?.id ?? null]));
  const opciones = {
    tiktok: { publicacionDirecta: env.GEEPER_TIKTOK_DIRECTA === "1" },
    meta: { config: env.GEEPER_META_CONFIG?.trim() || null, instagramUnificado: instagramUnificado(env) },
    aprobadas: (env.GEEPER_REDES_APROBADAS ?? "").split(",").map((r) => r.trim()).filter(esRedPuente),
  };
  return jsonR({ version: 1, apps, opciones, vuelta: Object.fromEntries(REDES_PUENTE.map((r) => [r, vueltaDe(base, r)])) }, 200, { "cache-control": "public, max-age=300" });
}

/**
 * Atiende `/api/oauth/<accion>/<red>`. `accion` y `red` llegan ya separados (vercel.json los pasa en la query).
 */
export async function manejarPuente(req: Request, accion: string, redCruda: string, env: EntornoPuente): Promise<Response> {
  const secreto = env.PUENTE_SECRETO?.trim() ?? "";
  const base = (env.PUENTE_URL?.trim() || new URL(req.url).origin).replace(/\/$/, "");

  if (accion === "apps" && req.method === "GET") return aplicacionesDelPuente(env, base);
  if (!esRedPuente(redCruda)) return jsonR({ error: "Red desconocida" }, 404);
  const red = redCruda;
  if (secreto.length < 32) return jsonR({ error: "El puente no está configurado" }, 503);
  const app = appDe(red, env);
  if (!app) return jsonR({ error: `La app de ${red} no está configurada en el puente` }, 503);

  if (accion === "vuelta" && req.method === "GET") return volverAGeeper(req, red, secreto);

  if (req.method !== "POST") return jsonR({ error: "Método no permitido" }, 405);
  const cuerpo = await leerCuerpo(req);
  if (!cuerpo) return jsonR({ error: "Pedido inválido" }, 400);

  const canjearPermiso = function () {
    const sobre = abrirSobre(texto(cuerpo.sobre) ?? "", secreto);
    const llave = texto(cuerpo.llave, 200);
    if (!sobre || !llave || sobre.r !== red) return jsonR({ error: "El permiso no es válido: vuelve a conectar" }, 400);
    if (sobre.e < Date.now()) return jsonR({ error: "La conexión tardó más de 10 minutos: vuelve a conectar" }, 400);
    if (!mismo(desafioDe(llave), sobre.d)) return jsonR({ error: "El permiso no es de esta conexión: vuelve a conectar" }, 403);
    return canjear(red, sobre.c, texto(cuerpo.verifier, 200), app, vueltaDe(base, red), red === "instagram" && instagramUnificado(env));
  };
  if (accion === "canje") return canjearPermiso();

  if (accion === "refrescar") {
    const refresco = texto(cuerpo.refresh_token);
    if (!refresco) return jsonR({ error: "Falta el refresh token" }, 400);
    if (red === "youtube") {
      return reenviar(await pedirRed("https://oauth2.googleapis.com/token", { method: "POST", body: form({ client_id: app.id, client_secret: app.secreto, grant_type: "refresh_token", refresh_token: refresco }) }));
    }
    if (red === "tiktok") {
      return reenviar(await pedirTiktok("https://open.tiktokapis.com/v2/oauth/token/", { client_key: app.id, client_secret: app.secreto, grant_type: "refresh_token", refresh_token: refresco }));
    }
    return jsonR({ error: "Esta red no se refresca por el puente" }, 400);
  }

  if (accion === "revocar" && red === "tiktok") {
    const token = texto(cuerpo.token);
    if (!token) return jsonR({ error: "Falta el token" }, 400);
    return reenviar(await pedirTiktok("https://open.tiktokapis.com/v2/oauth/revoke/", { client_key: app.id, client_secret: app.secreto, token }));
  }

  return jsonR({ error: "Acción desconocida" }, 404);
}

function volverAGeeper(req: Request, red: RedPuente, secreto: string) {
  const q = new URL(req.url).searchParams;
  const s = leerState(q.get("state"));
  if (!s) return new Response("La conexión no empezó en Geeper. Vuelve a Geeper y pulsa «Conectar».", { status: 400, headers: { "content-type": "text/plain; charset=utf-8", ...SIN_CACHE } });
  const destino = new URL(`http://${s.host}:${s.puerto}/api/cuentas/callback/${red}`);
  destino.searchParams.set("state", q.get("state")!);
  const error = q.get("error");
  const code = q.get("code");
  if (error || !code) {
    destino.searchParams.set("error", (error ?? "sin_codigo").slice(0, 100));
    const desc = q.get("error_description") ?? q.get("error_reason");
    if (desc) destino.searchParams.set("error_description", desc.slice(0, 300));
  } else {
    destino.searchParams.set("sobre", sellarSobre({ r: red, c: code, d: s.desafio, e: Date.now() + DURACION_SOBRE_MS }, secreto));
  }
  return new Response(null, { status: 302, headers: { location: destino.toString(), ...SIN_CACHE } });
}
