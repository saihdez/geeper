/**
 * Lee y guarda los datos de cada negocio en `<datos>/memoria/<idNegocio>.json`. Va aparte de
 * `negocios.json` porque su esquema descarta las claves que no conoce: una app anterior los borraría al
 * guardar. Sólo servidor.
 */
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { escribirAtomico } from "./archivos";
import { aplicarMemoria, contextoDeMemoria, hoyIso, llano, Memoria, memoriaVacia, type AccionMemoria, type ContextoNegocio, type ParaQue } from "./memoria";
import { negocioActivo, type Negocio } from "./negocios";
import { leerNegocios } from "./perfil-disco";
import { dirDatos } from "./rutas";

export const ARCHIVO_ROTO = "No pude leer los datos guardados de tu negocio. No los toqué: siguen en la carpeta de datos de Geeper.";

const ID_NEGOCIO = /^[A-Za-z0-9_-]{1,60}$/;

function archivoDe(idNegocio: string): string {
  if (!ID_NEGOCIO.test(idNegocio)) throw new Error("Ese negocio no existe.");
  return path.join(dirDatos(), "memoria", `${idNegocio}.json`);
}

export interface Lectura {
  memoria: Memoria;
  /** El archivo existe pero no se entiende: se avisa y no se pisa. */
  roto: boolean;
}

export function leerMemoria(idNegocio: string): Lectura {
  const archivo = archivoDe(idNegocio);
  let crudo: string;
  try {
    crudo = fs.readFileSync(archivo, "utf8");
  } catch (e) {
    return { memoria: memoriaVacia(), roto: (e as NodeJS.ErrnoException).code !== "ENOENT" };
  }
  try {
    return { memoria: Memoria.parse(JSON.parse(crudo)), roto: false };
  } catch {
    return { memoria: memoriaVacia(), roto: true };
  }
}

/** Un cambio a la vez: leer, cambiar y escribir no se pisan entre dos pedidos. */
let cola: Promise<unknown> = Promise.resolve();

export function cambiarMemoria(idNegocio: string, f: (m: Memoria) => Memoria): Promise<Memoria> {
  const turno = cola.then(async () => {
    const { memoria, roto } = leerMemoria(idNegocio);
    if (roto) throw new Error(ARCHIVO_ROTO);
    const nueva = f(memoria);
    await escribirAtomico(archivoDe(idNegocio), JSON.stringify(nueva, null, 2));
    return nueva;
  });
  cola = turno.catch(() => undefined);
  return turno;
}

export function accionMemoria(idNegocio: string, a: AccionMemoria): Promise<Memoria> {
  if (!leerNegocios().negocios.some((n) => n.id === idNegocio)) throw new Error("Ese negocio ya no existe. Recarga la página.");
  return cambiarMemoria(idNegocio, (m) => aplicarMemoria(m, a, { id: randomUUID(), hoy: hoyIso() }));
}

/** El negocio en uso y sus datos; null si todavía no hay negocio. */
export function memoriaActiva(): (Lectura & { negocio: Negocio }) | null {
  const negocio = negocioActivo(leerNegocios());
  return negocio && ID_NEGOCIO.test(negocio.id) ? { negocio, ...leerMemoria(negocio.id) } : null;
}

/** La memoria para armar pedidos y estilos: si no se puede leer, como si no hubiera nada. */
export function memoriaDe(idNegocio: string): Memoria {
  return ID_NEGOCIO.test(idNegocio) ? leerMemoria(idNegocio).memoria : memoriaVacia();
}

/**
 * El bloque del negocio para un pedido a la IA. null sin negocio o sin nada guardado: el pedido queda igual.
 * Es el único sitio de donde sale; las palabras que se escriben así NO van aquí (pueden ser nombres de
 * personas y este bloque puede viajar por internet).
 */
export function contextoNegocio(negocio: Pick<Negocio, "id" | "nombre"> | null, para: ParaQue, hoy = hoyIso()): ContextoNegocio | null {
  return negocio ? contextoDeMemoria(memoriaDe(negocio.id), negocio.nombre, hoy, para) : null;
}

/** El negocio que se llama como la marca de una campaña; null si ninguno (no se adivina). */
export function negocioDeMarca(marca: string): Negocio | null {
  const buscada = llano(marca);
  return buscada ? (leerNegocios().negocios.find((n) => llano(n.nombre) === buscada) ?? null) : null;
}
