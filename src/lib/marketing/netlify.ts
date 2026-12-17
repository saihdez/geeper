/**
 * Publica la web de un negocio en Netlify con un botón, por su API (plan gratis): la primera vez crea el
 * sitio y después sube una versión nueva del mismo ZIP que «Descargar» ya arma. Sin `GEEPER_NETLIFY_TOKEN`
 * (una llave personal de Netlify que pone el dueño en `.env.local`) no se ofrece: queda Netlify Drop a mano.
 * Sólo servidor.
 */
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
  if (r.status === 401 || r.status === 403) throw new Error("Netlify no aceptó la llave: revisa GEEPER_NETLIFY_TOKEN.");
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
