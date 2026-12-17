/**
 * La configuración de la Consola Dimerso (variables GEEPER_CONSOLA_*). Va aparte de enviar.ts para que
 * contenido-cliente.ts la lea sin cargar el envío de campañas, que a su vez arma el resumen de los anuncios.
 */
import { RUTA_CAMPANAS } from "./campanas";
import { secretoUsable, type Secreto } from "./firma";

export interface ConfigConsola {
  /** URL completa del endpoint (base + RUTA_CAMPANAS). */
  url: URL;
  /** La URL de la consola sin barra final (para armar otras rutas, como las de content/v1). */
  base: string;
  audiencia: string;
  secreto: Secreto;
}

export type Entorno = Record<string, string | undefined>;

const PATRON_AUDIENCIA = /^[a-z][a-z0-9-]{0,31}:[a-z][a-z0-9-]{0,31}$/;
const PATRON_LLAVE = /^[A-Za-z0-9_-]{1,32}$/;

/** La configuración de la consola, o null si falta algo o algo no es válido (entonces no se envía). */
export function configuracionConsola(env: Entorno = process.env): ConfigConsola | null {
  const base = env.GEEPER_CONSOLA_URL?.trim();
  const audiencia = env.GEEPER_CONSOLA_AUDIENCIA?.trim();
  const llave = env.GEEPER_CONSOLA_LLAVE?.trim() || "k1";
  const valor = env.GEEPER_CONSOLA_SECRETO;
  if (!base || !audiencia || !secretoUsable(valor)) return null;
  if (!PATRON_AUDIENCIA.test(audiencia) || !PATRON_LLAVE.test(llave)) return null;
  const sinBarra = base.replace(/\/+$/, "");
  let url: URL;
  try {
    url = new URL(`${sinBarra}${RUTA_CAMPANAS}`);
  } catch {
    return null;
  }
  if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password || url.search || url.hash) return null;
  return { url, base: sinBarra, audiencia, secreto: { id: llave, valor } };
}
