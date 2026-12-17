/**
 * Guarda el marketing de cada negocio en `<datos>/marketing/<idNegocio>.json` (no toca la base). Un archivo
 * que no se puede leer no se pisa: queda al lado con `.roto-<fecha>` y se empieza vacío. Sólo servidor.
 */
import fs from "node:fs";
import path from "node:path";
import { leerNegocios } from "../perfil-disco";
import { dirDatos } from "../rutas";
import { MarketingNegocio, marketingVacio } from "./esquema";

const ID_NEGOCIO = /^[A-Za-z0-9_-]{1,60}$/;

function archivoDe(idNegocio: string): string {
  if (!ID_NEGOCIO.test(idNegocio)) throw new Error("Ese negocio no existe.");
  return path.join(dirDatos(), "marketing", `${idNegocio}.json`);
}

export function leerMarketing(idNegocio: string): MarketingNegocio {
  let texto: string;
  try {
    texto = fs.readFileSync(archivoDe(idNegocio), "utf8");
  } catch {
    return marketingVacio();
  }
  try {
    const r = MarketingNegocio.safeParse(JSON.parse(texto));
    if (r.success) return r.data;
  } catch {
    /* abajo */
  }
  const archivo = archivoDe(idNegocio);
  fs.renameSync(archivo, `${archivo}.roto-${Date.now()}`);
  return marketingVacio();
}

export function guardarMarketing(idNegocio: string, entrada: unknown): MarketingNegocio {
  if (!leerNegocios().negocios.some((n) => n.id === idNegocio)) throw new Error("Ese negocio ya no existe. Recarga la página.");
  const m = MarketingNegocio.parse(entrada);
  const archivo = archivoDe(idNegocio);
  fs.mkdirSync(path.dirname(archivo), { recursive: true });
  fs.writeFileSync(`${archivo}.tmp`, JSON.stringify(m, null, 2));
  fs.renameSync(`${archivo}.tmp`, archivo);
  return m;
}

export function cambiarMarketing(idNegocio: string, cambio: (m: MarketingNegocio) => MarketingNegocio): MarketingNegocio {
  return guardarMarketing(idNegocio, cambio(leerMarketing(idNegocio)));
}

/** Todos los negocios con su marketing (para el calendario, el piloto y los reportes). */
export function negociosConMarketing() {
  return leerNegocios().negocios.filter((n) => ID_NEGOCIO.test(n.id)).map((n) => ({ negocio: n, marketing: leerMarketing(n.id) }));
}

/** El negocio de una cuenta de redes (la primera que la tenga). */
export function negocioDeCuenta(): Map<string, string> {
  const out = new Map<string, string>();
  for (const { negocio, marketing } of negociosConMarketing()) for (const c of marketing.cuentas) if (!out.has(c)) out.set(c, negocio.id);
  return out;
}
