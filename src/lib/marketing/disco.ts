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

/** Suma cuentas a un negocio (al conectarlas «para» él). Las que ya tenía quedan; el tope es el del esquema. */
export function sumarCuentas(idNegocio: string, ids: string[]): void {
  cambiarMarketing(idNegocio, (m) => ({ ...m, cuentas: [...new Set([...m.cuentas, ...ids])].slice(0, 20) }));
}

/** Deja una cuenta exactamente en estos negocios: la quita de los demás. */
export function asignarCuenta(idCuenta: string, negocios: string[]): void {
  const quiero = new Set(negocios);
  for (const { negocio, marketing } of negociosConMarketing()) {
    const tiene = marketing.cuentas.includes(idCuenta);
    if (quiero.has(negocio.id) && !tiene) sumarCuentas(negocio.id, [idCuenta]);
    if (!quiero.has(negocio.id) && tiene) cambiarMarketing(negocio.id, (m) => ({ ...m, cuentas: m.cuentas.filter((c) => c !== idCuenta) }));
  }
}

/** Los negocios de cada cuenta (una cuenta puede servir a varios). */
export function negociosPorCuenta(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const { negocio, marketing } of negociosConMarketing()) for (const c of marketing.cuentas) out.set(c, [...(out.get(c) ?? []), negocio.id]);
  return out;
}

/** El negocio de una cuenta de redes (la primera que la tenga). */
export function negocioDeCuenta(): Map<string, string> {
  const out = new Map<string, string>();
  for (const { negocio, marketing } of negociosConMarketing()) for (const c of marketing.cuentas) if (!out.has(c)) out.set(c, negocio.id);
  return out;
}
