/**
 * El lado de la PC del puente de OAuth (puente-servidor.ts, docs/PUBLICAR.md §7b): si la persona no cargó una
 * app propia en «Apps de las redes», Geeper usa las apps de Dimerso a través de geeper.vercel.app. La red
 * vuelve al puente, el puente rebota a esta PC con el código sellado, y esta PC lo canjea por el puente con
 * una llave que nunca salió de aquí.
 *
 * `GEEPER_PUENTE_URL` cambia el puente (pruebas o un puente propio); `GEEPER_PUENTE=0` lo apaga.
 */
import { ErrorRed } from "./tipos";
import { errorDe, pedir } from "./http";
import { registrarSecreto } from "./secretos";
import { esRedPuente, vueltaDe, type RedPuente } from "./puente-servidor";
import type { IdRed, PermisoPuente } from "./tipos";

export type { PermisoPuente };

export const PUENTE_POR_DEFECTO = "https://geeper.vercel.app";
const CACHE_MS = 10 * 60_000;
const CACHE_FALLO_MS = 5 * 60_000;

export function urlPuente(env: Record<string, string | undefined> = process.env): string | null {
  if (env.GEEPER_PUENTE === "0") return null;
  const u = (env.GEEPER_PUENTE_URL?.trim() || PUENTE_POR_DEFECTO).replace(/\/$/, "");
  try {
    const p = new URL(u);
    // Sólo https (o un puente local de pruebas): por aquí pasan los permisos de las cuentas.
    return p.protocol === "https:" || p.hostname === "127.0.0.1" || p.hostname === "localhost" ? u : null;
  } catch {
    return null;
  }
}

export type AppsPuente = Partial<Record<RedPuente, string>>;

/** Lo que el puente dice de la app de Meta: su configuración de inicio de sesión y si Instagram entra por ella. */
export interface MetaPuente {
  config: string | null;
  instagramUnificado: boolean;
}
const SIN_META: MetaPuente = { config: null, instagramUnificado: false };

let cache: { apps: AppsPuente; hasta: number; tiktokDirecta?: boolean; meta?: MetaPuente; aprobadas?: RedPuente[] } | null = null;

/** Los id públicos de las apps de Dimerso. Sin internet o sin puente, ninguno (no es un error). */
export async function cargarAppsPuente(ahora = Date.now()): Promise<AppsPuente> {
  if (cache && cache.hasta > ahora) return cache.apps;
  const base = urlPuente();
  let apps: AppsPuente = {};
  let tiktokDirecta = false;
  let meta = SIN_META;
  let aprobadas: RedPuente[] = [];
  if (base) {
    try {
      const r = await pedir(`${base}/api/oauth/apps`, { timeout: 8_000 });
      if (r.ok) {
        const j = (await r.json()) as {
          apps?: Record<string, unknown>;
          opciones?: { tiktok?: { publicacionDirecta?: unknown }; meta?: { config?: unknown; instagramUnificado?: unknown }; aprobadas?: unknown };
        };
        tiktokDirecta = j.opciones?.tiktok?.publicacionDirecta === true;
        const lista = j.opciones?.aprobadas;
        if (Array.isArray(lista)) aprobadas = lista.filter((r): r is RedPuente => typeof r === "string" && esRedPuente(r));
        const config = j.opciones?.meta?.config;
        // Un id de configuración de Meta es un número; cualquier otra cosa se ignora.
        if (typeof config === "string" && /^\d{5,30}$/.test(config)) meta = { config, instagramUnificado: j.opciones?.meta?.instagramUnificado === true };
        for (const [red, id] of Object.entries(j.apps ?? {})) if (esRedPuente(red) && typeof id === "string" && id.trim()) apps[red] = id.trim();
      }
    } catch {
      apps = {};
    }
  }
  cache = { apps, tiktokDirecta, meta, aprobadas, hasta: ahora + (Object.keys(apps).length ? CACHE_MS : CACHE_FALLO_MS) };
  return apps;
}

/** Si la app de TikTok de Dimerso ya puede publicar en público (pasó la auditoría). */
export function tiktokDirectaPorPuente(): boolean {
  return cache?.tiktokDirecta === true;
}

/** Si la red ya aprobó la app de Dimerso para cualquier cuenta; si no, sólo entran las autorizadas (de prueba). */
export function aprobadaPorPuente(red: IdRed): boolean {
  return (cache?.aprobadas ?? []).includes(red as RedPuente);
}

/** La configuración de inicio de sesión de la app de Meta de Dimerso (`config_id`), si el puente la dio. */
export function metaPorPuente(): MetaPuente {
  return cache?.meta ?? SIN_META;
}

/** Lo último que se supo (sin salir a internet): para las funciones que no pueden esperar. */
export function appsPuenteEnCache(): AppsPuente {
  return cache?.apps ?? {};
}

/** Para pruebas. */
export function olvidarAppsPuente(apps?: AppsPuente, tiktokDirecta = false, meta: MetaPuente = SIN_META) {
  cache = apps ? { apps, tiktokDirecta, meta, hasta: Date.now() + CACHE_MS } : null;
}

export function vueltaPuente(red: IdRed): string {
  const base = urlPuente();
  if (!base) throw new ErrorRed("red", "El puente de conexión de Geeper está apagado (GEEPER_PUENTE=0)");
  return vueltaDe(base, red as RedPuente);
}

/**
 * Pide algo al puente y devuelve la respuesta de la red (el puente la reenvía tal cual), para que cada red use
 * sus mismos clasificadores de errores. Errores del puente mismo (503 sin configurar, 400 sobre vencido) se
 * explican aparte.
 */
export async function pedirPuente<T>(
  accion: "canje" | "refrescar" | "revocar",
  red: IdRed,
  cuerpo: Record<string, string | undefined>,
  contexto: string,
  clasificar?: (cuerpo: string) => ErrorRed | null,
): Promise<T> {
  const base = urlPuente();
  if (!base) throw new ErrorRed("red", "El puente de conexión de Geeper está apagado (GEEPER_PUENTE=0)");
  const r = await pedir(`${base}/api/oauth/${accion}/${red}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(cuerpo),
    redirect: "error",
  });
  const texto = await r.text().catch(() => "");
  if (!r.ok) {
    let propio: string | null = null;
    try {
      const j = JSON.parse(texto) as { error?: unknown };
      if (typeof j.error === "string") propio = j.error;
    } catch {
      propio = null;
    }
    // Los errores propios del puente traen `error` como texto; los de la red, su propio formato.
    if (propio) throw new ErrorRed(r.status === 503 ? "red" : "auth", `${contexto}: ${propio}`, undefined, r.status);
    throw await errorDe(new Response(texto, { status: r.status, headers: r.headers }), contexto, clasificar);
  }
  const j = JSON.parse(texto) as T;
  return j;
}

/** Marca con la que se guarda, dentro del refresh token cifrado, que la cuenta se conectó por el puente. */
export const PREFIJO_PUENTE = "geeper-puente:";

export function marcarRefresco(refresco: string, via: "propia" | "puente"): string {
  return via === "puente" ? `${PREFIJO_PUENTE}${refresco}` : refresco;
}

export function leerRefresco(guardado: string | null): { refresco: string | null; via: "propia" | "puente" } {
  if (guardado?.startsWith(PREFIJO_PUENTE)) {
    const refresco = guardado.slice(PREFIJO_PUENTE.length);
    registrarSecreto(refresco);
    return { refresco, via: "puente" };
  }
  return { refresco: guardado, via: "propia" };
}
