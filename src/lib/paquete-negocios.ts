/**
 * Llevar empresas de una PC a otra: el archivo que se exporta e importa en «Mi negocio». Lleva cada negocio
 * con su familia (productos y clientes), su perfil y su marketing. Pura: el disco está en
 * src/servicios/negocios/paquete.ts.
 *
 * Nunca lleva las cuentas de redes ni sus claves (son de cada PC), ni el contacto y las notas de un cliente
 * (datos de una persona real, que no salen de la PC).
 */
import { z } from "zod";
import { MarketingNegocio } from "./marketing/esquema";
import { llano, Memoria } from "./memoria";
import { conLazosValidos, ListaNegocios, Negocio } from "./negocios";

export const FORMATO_PAQUETE = "geeper-negocios";
export const VERSION_PAQUETE = 1;
export const MAX_NEGOCIOS = 50;
/** El archivo entero y cada logo: el pedido tiene que caber en el tope del servidor. */
export const MAX_BYTES_PAQUETE = 8 * 1024 ** 2;
export const MAX_BYTES_LOGO = 1024 ** 2;

/** El id del negocio que había antes de «Mis negocios»: es el mismo en todas las PC, no identifica a nadie. */
const ID_COMUN = "principal";

export const Logo = z.object({ nombre: z.string().regex(/^[A-Za-z0-9._-]{1,120}$/), base64: z.base64().max(Math.ceil(MAX_BYTES_LOGO / 3) * 4) });

const Entrada = z.object({
  /** Sin `logo`: es una ruta de la otra PC. Va aparte, con su contenido. */
  negocio: Negocio.omit({ logo: true }).extend({ id: z.string().regex(/^[A-Za-z0-9_-]{1,60}$/) }),
  logo: Logo.optional(),
  memoria: Memoria,
  marketing: MarketingNegocio,
});
export type EntradaPaquete = z.infer<typeof Entrada>;

export const PaqueteNegocios = z.object({
  formato: z.literal(FORMATO_PAQUETE),
  version: z.literal(VERSION_PAQUETE),
  exportado: z.iso.datetime(),
  negocios: z.array(Entrada).min(1).max(MAX_NEGOCIOS),
}).refine((p) => new Set(p.negocios.map((e) => e.negocio.id)).size === p.negocios.length, "El archivo trae el mismo negocio dos veces.");
export type PaqueteNegocios = z.infer<typeof PaqueteNegocios>;

/** Lee el archivo y, si no sirve, lo dice en palabras simples. */
export function leerPaquete(crudo: unknown): PaqueteNegocios {
  const cabeza = z.object({ formato: z.literal(FORMATO_PAQUETE), version: z.number() }).safeParse(crudo);
  if (!cabeza.success) throw new Error("Ese archivo no es una empresa exportada de Geeper.");
  if (cabeza.data.version > VERSION_PAQUETE) throw new Error("Ese archivo es de un Geeper más nuevo. Actualiza Geeper en esta PC y vuelve a importarlo.");
  const r = PaqueteNegocios.safeParse(crudo);
  if (!r.success) throw new Error("El archivo está incompleto o dañado. Vuelve a exportarlo en la otra PC.");
  return r.data;
}

/**
 * Los negocios que van juntos: el elegido, sus productos y los clientes de todos ellos. De un producto va
 * también su empresa (cumple sus reglas), pero no sus hermanos. De un cliente, sólo él. Sin id, todos.
 */
export function familiaDe(l: ListaNegocios, id?: string): Negocio[] {
  if (id === undefined) return l.negocios;
  const n = l.negocios.find((x) => x.id === id);
  if (!n) throw new Error("Ese negocio ya no existe. Recarga la página.");
  const marcas = new Set([id, ...l.negocios.filter((x) => x.empresa === id).map((x) => x.id)]);
  return l.negocios.filter((x) => marcas.has(x.id) || x.id === n.empresa || (x.clienteDe && marcas.has(x.clienteDe)));
}

/** El marketing sin lo que es de esta PC ni los datos de una persona. */
export function marketingParaLlevar(m: MarketingNegocio): MarketingNegocio {
  return { ...m, cuentas: [], cliente: { ...m.cliente, contacto: "", notas: "" }, web: { ...m.web, id: null, sitioNetlify: "" } };
}

/** El marketing que llega, con lo que ya había en esta PC y el archivo no trae. */
export function marketingAlLlegar(llega: MarketingNegocio, aqui: MarketingNegocio): MarketingNegocio {
  return {
    ...marketingParaLlevar(llega),
    cuentas: aqui.cuentas,
    cliente: { ...llega.cliente, contacto: aqui.cliente.contacto, notas: aqui.cliente.notas },
    web: { ...llega.web, id: aqui.web.id, sitioNetlify: aqui.web.sitioNetlify },
  };
}

export interface PlanImportar {
  /** Cómo queda la lista. El negocio en uso no cambia, salvo que no hubiera ninguno. */
  lista: ListaNegocios;
  /** Id en el archivo → id en esta PC. */
  ids: Map<string, string>;
  nuevos: string[];
  /** Los que ya estaban: sus datos se reemplazan por los del archivo. */
  actualizados: string[];
}

/** Es el mismo si tiene el mismo id o, si no, si es el único que se llama igual. */
function buscar(l: ListaNegocios, n: { id: string; nombre: string }, tomados: Set<string>): Negocio | undefined {
  const libres = l.negocios.filter((x) => !tomados.has(x.id));
  const mismoId = n.id === ID_COMUN ? undefined : libres.find((x) => x.id === n.id);
  if (mismoId) return mismoId;
  const iguales = libres.filter((x) => llano(x.nombre) === llano(n.nombre));
  return iguales.length === 1 ? iguales[0] : undefined;
}

export function planImportar(l: ListaNegocios, p: PaqueteNegocios, nuevoId: () => string): PlanImportar {
  const ids = new Map<string, string>();
  const tomados = new Set<string>();
  const nuevos: string[] = [];
  const actualizados: string[] = [];
  // Primero los que tienen el mismo id: que un nombre repetido no se quede con el de otro.
  const orden = [...p.negocios].sort((a, b) => Number(l.negocios.some((x) => x.id === b.negocio.id)) - Number(l.negocios.some((x) => x.id === a.negocio.id)));
  for (const { negocio } of orden) {
    const ya = buscar(l, negocio, tomados);
    const id = ya?.id ?? (negocio.id === ID_COMUN || l.negocios.some((x) => x.id === negocio.id) ? nuevoId() : negocio.id);
    ids.set(negocio.id, id);
    tomados.add(id);
  }
  const lazo = (ref?: string) => (ref === undefined ? undefined : ids.get(ref));
  const llegan = new Map<string, Negocio>();
  for (const { negocio } of p.negocios) {
    const id = ids.get(negocio.id)!;
    const aqui = l.negocios.find((x) => x.id === id);
    (aqui ? actualizados : nuevos).push(negocio.nombre);
    const suelto = lazo(negocio.empresa) === undefined && lazo(negocio.clienteDe) === undefined;
    llegan.set(id, {
      ...negocio,
      id,
      logo: aqui?.logo,
      creado: aqui?.creado ?? negocio.creado,
      modo: aqui?.modo ?? negocio.modo,
      // Si su empresa no viene en el archivo, sigue siendo de quien ya era aquí.
      empresa: suelto ? aqui?.empresa : lazo(negocio.empresa),
      clienteDe: suelto ? aqui?.clienteDe : lazo(negocio.clienteDe),
      identidad: lazo(negocio.identidad) ?? aqui?.identidad,
    });
  }
  const negocios = [...l.negocios.map((n) => llegan.get(n.id) ?? n), ...[...llegan.values()].filter((n) => !l.negocios.some((x) => x.id === n.id))];
  if (negocios.length > MAX_NEGOCIOS) throw new Error(`Caben ${MAX_NEGOCIOS} negocios y con este archivo serían ${negocios.length}. Borra alguno que ya no uses.`);
  const primero = p.negocios.find((e) => !e.negocio.empresa && !e.negocio.clienteDe) ?? p.negocios[0]!;
  const activo = l.negocios.some((n) => n.id === l.activo) ? l.activo : (l.negocios[0]?.id ?? ids.get(primero.negocio.id)!);
  return { lista: conLazosValidos(ListaNegocios.parse({ activo, negocios })), ids, nuevos, actualizados };
}

/** «dimerso-2026-12-30.geeper.json» */
export function nombreDelPaquete(nombre: string, hoy: string): string {
  return `${llano(nombre).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "negocios"}-${hoy}.geeper.json`;
}
