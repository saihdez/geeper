/**
 * Publica en Netlify con un botón, por su API (plan gratis): la primera vez crea el sitio y después sube
 * una versión nueva del mismo ZIP que «Descargar» ya arma. Lo usan las webs de negocios y las invitaciones.
 * La llave personal de Netlify viene de `GEEPER_NETLIFY_TOKEN` o de la que la persona pega en la app
 * (guardada cifrada en `netlify.json` de la carpeta de configuración). Sin llave queda Netlify Drop a mano.
 * Sólo servidor.
 */
import path from "node:path";
import { z } from "zod";
import { escribirPrivado, leerPrivado } from "../redes/archivo-privado";
import { cifrar, descifrar } from "../redes/cifrado";
import { dirConfig } from "../redes/config";
import { registrarSecreto } from "../redes/secretos";

const API = "https://api.netlify.com/api/v1";
const TIEMPO_LIMITE_MS = 60_000;

export function llaveNetlify(env: Record<string, string | undefined> = process.env): string | null {
  const v = env.GEEPER_NETLIFY_TOKEN?.trim();
  return v && v.length >= 20 ? v : null;
}

type Pedir = typeof fetch;

async function llamar<T>(pedir: Pedir, llave: string, ruta: string, init: RequestInit): Promise<T> {
  const r = await pedir(`${API}${ruta}`, {
    ...init,
    redirect: "error",
    signal: AbortSignal.timeout(TIEMPO_LIMITE_MS),
    headers: { authorization: `Bearer ${llave}`, ...(init.headers ?? {}) },
  });
  if (r.status === 401 || r.status === 403) throw new Error("Netlify no aceptó la llave: conéctalo otra vez con una llave nueva.");
  if (r.status === 404) throw new Error("Ese sitio ya no existe en Netlify: borra el sitio guardado y vuelve a publicar.");
  if (r.status === 429) throw new Error("Netlify pide esperar un poco antes de publicar otra vez.");
  if (!r.ok) throw new Error(`Netlify respondió ${r.status}. Inténtalo más tarde.`);
  return (await r.json()) as T;
}

/** Nombre de sitio válido para Netlify (letras, números y guiones), con un sufijo para no chocar. */
export function nombreDeSitio(negocio: string, sufijo: string): string {
  const base = negocio.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "web";
  return `${base}-${sufijo}`.slice(0, 63);
}

export interface Publicada {
  sitio: string;
  url: string;
}

export async function publicarEnNetlify(op: { zip: Uint8Array; sitio: string | null; nombre: string; llave: string; pedir?: Pedir }): Promise<Publicada> {
  const pedir = op.pedir ?? fetch;
  let sitio = op.sitio;
  let url: string | null = null;
  if (!sitio) {
    const s = await llamar<{ id: string; ssl_url?: string; url?: string }>(pedir, op.llave, "/sites", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: op.nombre }),
    });
    sitio = s.id;
    url = s.ssl_url ?? s.url ?? null;
  }
  const d = await llamar<{ ssl_url?: string; url?: string }>(pedir, op.llave, `/sites/${encodeURIComponent(sitio)}/deploys`, {
    method: "POST",
    headers: { "content-type": "application/zip" },
    body: op.zip as BodyInit,
  });
  url = d.ssl_url ?? url ?? d.url ?? null;
  if (!url) throw new Error("Netlify publicó la web pero no dijo su dirección.");
  return { sitio, url };
}

// ── Llave guardada desde la app ───────────────────────────────────────────────────────────────────

const rutaLlave = () => path.join(dirConfig(), "netlify.json");
const Guardada = z.object({ llave: z.string().min(20), cuenta: z.string().optional() });

function leerGuardada(): z.infer<typeof Guardada> | null {
  try {
    const g = Guardada.parse(JSON.parse(descifrar(leerPrivado(rutaLlave()).toString("utf8"))));
    registrarSecreto(g.llave);
    return g;
  } catch {
    return null; // sin archivo, o cifrado con otra clave: como no conectado
  }
}

/** La llave con la que se publica: la de `GEEPER_NETLIFY_TOKEN` o la conectada desde la app. */
export function llaveNetlifyActual(): string | null {
  return llaveNetlify() ?? leerGuardada()?.llave ?? null;
}

export interface EstadoNetlify {
  conectado: boolean;
  /** Correo o nombre de la cuenta conectada (si se conectó desde la app). */
  cuenta?: string;
  /** La llave viene de la configuración del equipo y no se puede quitar desde la app. */
  fija: boolean;
}

export function estadoNetlify(): EstadoNetlify {
  if (llaveNetlify()) return { conectado: true, fija: true };
  const g = leerGuardada();
  return { conectado: !!g, cuenta: g?.cuenta, fija: false };
}

/** Comprueba la llave con Netlify y la guarda cifrada. Devuelve la cuenta. */
export async function conectarNetlify(llave: string, pedir: Pedir = fetch): Promise<string> {
  const limpia = llave.trim();
  if (limpia.length < 20 || /\s/.test(limpia)) throw new Error("Eso no parece una llave de Netlify: copia la que te mostró al crearla (una sola línea larga).");
  const u = await llamar<{ email?: string; full_name?: string }>(pedir, limpia, "/user", { method: "GET" }).catch((e: Error) => {
    throw new Error(/no aceptó/.test(e.message) ? "Netlify no aceptó esa llave. Crea una nueva y pégala completa." : e.message);
  });
  const cuenta = u.email || u.full_name || "tu cuenta";
  escribirPrivado(rutaLlave(), cifrar(JSON.stringify({ llave: limpia, cuenta })));
  return cuenta;
}

export async function desconectarNetlify(): Promise<void> {
  const { rm } = await import("node:fs/promises");
  await rm(rutaLlave(), { force: true });
}

// ── Piezas para publicar ──────────────────────────────────────────────────────────────────────────

export interface Sitio {
  id: string;
  url: string;
}

const urlDe = (s: { ssl_url?: string; url?: string }) => s.ssl_url ?? s.url ?? null;

/** Crea un sitio vacío con el primer nombre libre (si está tomado, Netlify responde 422); al final, con sufijo. */
export async function crearSitio(llave: string, nombres: string[], sufijo: string, pedir: Pedir = fetch): Promise<Sitio> {
  for (const n of [...nombres, `${nombres[0]}-${sufijo}`.slice(0, 63)]) {
    const r = await pedir(`${API}/sites`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(TIEMPO_LIMITE_MS),
      headers: { authorization: `Bearer ${llave}`, "content-type": "application/json" },
      body: JSON.stringify({ name: n }),
    });
    if (r.status === 422) continue; // nombre tomado
    if (r.status === 401 || r.status === 403) throw new Error("Netlify no aceptó la llave: conéctalo otra vez con una llave nueva.");
    if (!r.ok) throw new Error(`Netlify respondió ${r.status} al crear el sitio. Inténtalo más tarde.`);
    const s = (await r.json()) as { id: string; ssl_url?: string; url?: string };
    const url = urlDe(s);
    if (!url) throw new Error("Netlify creó el sitio pero no dijo su dirección.");
    return { id: s.id, url };
  }
  throw new Error("Ese nombre de sitio ya está tomado en Netlify. Inténtalo otra vez.");
}

/** Cambia el nombre del sitio (y con él su dirección `nombre.netlify.app`). */
export async function renombrarSitio(llave: string, sitio: string, nombre: string, pedir: Pedir = fetch): Promise<Sitio> {
  const r = await pedir(`${API}/sites/${encodeURIComponent(sitio)}`, {
    method: "PATCH", redirect: "error", signal: AbortSignal.timeout(TIEMPO_LIMITE_MS),
    headers: { authorization: `Bearer ${llave}`, "content-type": "application/json" },
    body: JSON.stringify({ name: nombre }),
  });
  if (r.status === 422) throw new Error(`«${nombre}» ya lo usa otra persona en Netlify. Prueba otro.`);
  if (r.status === 401 || r.status === 403) throw new Error("Netlify no aceptó la llave: conéctalo otra vez con una llave nueva.");
  if (!r.ok) throw new Error(`Netlify respondió ${r.status} al cambiar el nombre. Inténtalo más tarde.`);
  const s = (await r.json()) as { id: string; ssl_url?: string; url?: string };
  return { id: s.id, url: urlDe(s) ?? `https://${nombre}.netlify.app` };
}

/** El sitio de la cuenta que responde en esa dirección (para adoptar uno subido antes con Netlify Drop). */
export async function buscarSitioPorUrl(llave: string, url: string, pedir: Pedir = fetch): Promise<Sitio | null> {
  const host = new URL(url).host.toLowerCase();
  for (let pagina = 1; pagina <= 5; pagina++) {
    const sitios = await llamar<{ id: string; ssl_url?: string; url?: string; custom_domain?: string | null; name?: string }[]>(pedir, llave, `/sites?filter=all&per_page=100&page=${pagina}`, { method: "GET" });
    const s = sitios.find((x) => [x.ssl_url, x.url].some((u) => u && new URL(u).host.toLowerCase() === host) || x.custom_domain?.toLowerCase() === host || `${x.name}.netlify.app` === host);
    if (s) return { id: s.id, url: urlDe(s) ?? url };
    if (sitios.length < 100) break;
  }
  return null;
}

/** Sube el ZIP como versión nueva del sitio y espera a que quede publicada (hasta ~1 min). */
export async function subirZip(llave: string, sitio: string, zip: Uint8Array, pedir: Pedir = fetch, esperaMs = 2000): Promise<string | null> {
  const d = await llamar<{ id: string; state?: string; ssl_url?: string; url?: string; error_message?: string }>(pedir, llave, `/sites/${encodeURIComponent(sitio)}/deploys`, {
    method: "POST",
    headers: { "content-type": "application/zip" },
    body: zip as BodyInit,
  });
  let estado = d;
  for (let i = 0; i < 30 && estado.state && !["ready", "error"].includes(estado.state); i++) {
    await new Promise((r) => setTimeout(r, esperaMs));
    estado = await llamar(pedir, llave, `/deploys/${encodeURIComponent(d.id)}`, { method: "GET" });
  }
  if (estado.state === "error") throw new Error(`Netlify no pudo publicarla${estado.error_message ? `: ${estado.error_message}` : ""}.`);
  return urlDe(estado) ?? urlDe(d);
}
