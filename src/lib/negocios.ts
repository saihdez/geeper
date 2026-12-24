/**
 * «Mis negocios»: varios perfiles de «Tu negocio» y cuál está en uso. Los formularios siguen leyendo
 * «el perfil» (perfil.ts): es el del negocio activo. Pura: sin disco ni red (perfil-disco.ts guarda en
 * la PC y perfil-cliente.ts en el navegador, en la web).
 */
import { z } from "zod";
import { PerfilNegocio } from "./perfil";

export const Negocio = PerfilNegocio.extend({
  id: z.string().min(1).max(60),
  /** Id del negocio del que es un producto (Farol es de Dimerso). Cada uno conserva su propia imagen. */
  empresa: z.string().max(60).optional(),
  /**
   * Id del negocio del que es cliente (un salón que usa Booka). No es un producto: se le hace marketing como
   * negocio propio, y ni sus datos van a los pedidos del otro ni los del otro a los suyos.
   */
  clienteDe: z.string().max(60).optional(),
  /**
   * Con qué identidad trabaja (colores, letra, portadas y aspecto de sus webs), si no es la suya: el id de
   * otra marca o el nombre interno de una identidad aparte. Su nombre, su logo y sus datos son siempre suyos.
   */
  identidad: z.string().max(120).optional(),
});
export type Negocio = z.infer<typeof Negocio>;

export const ListaNegocios = z.object({ activo: z.string().nullable(), negocios: z.array(Negocio).max(50) });
export type ListaNegocios = z.infer<typeof ListaNegocios>;

export const AccionNegocios = z.discriminatedUnion("accion", [
  // Sin `id` es uno nuevo; con él, los datos reemplazan a los que había (lo que se borró, se borra).
  z.object({ accion: z.literal("guardar"), id: z.string().optional(), datos: z.record(z.string(), z.unknown()) }),
  z.object({ accion: z.literal("activar"), id: z.string() }),
  z.object({ accion: z.literal("borrar"), id: z.string() }),
  z.object({ accion: z.literal("identidad"), id: z.string(), identidad: z.string().min(1).max(120).nullable() }),
]);
export type AccionNegocios = z.infer<typeof AccionNegocios>;

export const SIN_NEGOCIOS: ListaNegocios = { activo: null, negocios: [] };

/** El que ya había antes de «Mis negocios» (o ninguno). */
export function listaDesdePerfil(p: PerfilNegocio | null): ListaNegocios {
  return p ? { activo: "principal", negocios: [{ ...p, id: "principal" }] } : SIN_NEGOCIOS;
}

export function negocioActivo(l: ListaNegocios): Negocio | null {
  return l.negocios.find((n) => n.id === l.activo) ?? l.negocios[0] ?? null;
}

/** Cambia lo que se mande del negocio en uso (lo demás queda); sin ninguno, lo crea. */
export function guardarEnActivo(l: ListaNegocios, cambios: object, nuevoId: string): ListaNegocios {
  const actual = negocioActivo(l);
  const n = Negocio.parse({ ...(actual ?? {}), ...cambios, id: actual?.id ?? nuevoId });
  return { activo: n.id, negocios: actual ? l.negocios.map((x) => (x.id === n.id ? n : x)) : [n] };
}

const tieneDebajo = (l: ListaNegocios, id?: string) => id !== undefined && l.negocios.some((n) => n.empresa === id || n.clienteDe === id);

/** Los que pueden tener productos: los que no son producto ni cliente de otro (un solo nivel). */
export const empresasPosibles = (l: ListaNegocios, id?: string): Negocio[] =>
  id !== undefined && l.negocios.some((n) => n.empresa === id) ? [] : l.negocios.filter((n) => !n.empresa && !n.clienteDe && n.id !== id);

/** Los que pueden tener clientes: cualquiera (empresa o producto) que no sea, a su vez, un cliente. */
export const conClientesPosibles = (l: ListaNegocios, id?: string): Negocio[] =>
  tieneDebajo(l, id) ? [] : l.negocios.filter((n) => !n.clienteDe && n.id !== id);

export const clientesDe = (l: ListaNegocios, id: string): Negocio[] => l.negocios.filter((n) => n.clienteDe === id);

/**
 * Lo que se ve trabajando con uno: lo suyo y, si es una empresa, lo de sus productos (los vende ella). Lo de
 * los clientes nunca se mezcla: se ve al trabajar con ese cliente.
 */
export const alcance = (l: ListaNegocios, id: string): Set<string> => new Set([id, ...l.negocios.filter((n) => n.empresa === id).map((n) => n.id)]);

/** Las marcas que pueden prestar su identidad: las que usan la suya (un solo nivel). */
export const identidadesPosibles = (l: ListaNegocios, id: string): Negocio[] =>
  l.negocios.some((n) => n.identidad === id) ? [] : l.negocios.filter((n) => !n.identidad && n.id !== id);

/** Quita los lazos que no valen: a un negocio que ya no está, a sí mismo o a uno que también es producto. */
export function conLazosValidos(l: ListaNegocios): ListaNegocios {
  const cliente = new Map(l.negocios.map((n) => [n.id, !!n.clienteDe]));
  const deQuien = (n: Negocio) => (n.clienteDe && n.clienteDe !== n.id && cliente.get(n.clienteDe) === false ? n.clienteDe : undefined);
  const sueltos = new Set(l.negocios.filter((n) => !n.empresa && !deQuien(n)).map((n) => n.id));
  const prestada = new Map(l.negocios.map((n) => [n.id, !!n.identidad]));
  return {
    ...l,
    negocios: l.negocios.map((n) => ({
      ...n,
      empresa: !deQuien(n) && n.empresa && sueltos.has(n.empresa) ? n.empresa : undefined,
      clienteDe: deQuien(n),
      // Una marca que a su vez usa la de otra no presta la suya.
      identidad: n.identidad && n.identidad !== n.id && !prestada.get(n.identidad) ? n.identidad : undefined,
    })),
  };
}

/** Cada empresa (o negocio suelto) con sus productos, en el orden en que se agregaron. Los clientes, con `clientesDe`. */
export function familias(l: ListaNegocios): { negocio: Negocio; productos: Negocio[] }[] {
  const { negocios } = conLazosValidos(l);
  return negocios.filter((n) => !n.empresa && !n.clienteDe).map((negocio) => ({ negocio, productos: negocios.filter((n) => n.empresa === negocio.id) }));
}

function revisarEmpresa(l: ListaNegocios, n: Negocio): Negocio {
  if (n.clienteDe && (n.empresa || !conClientesPosibles(l, n.id).some((x) => x.id === n.clienteDe))) {
    throw new Error("Un cliente sólo puede ser de una marca que no sea cliente de otra, y no puede tener productos ni clientes.");
  }
  if (n.empresa && !empresasPosibles(l, n.id).some((x) => x.id === n.empresa)) {
    throw new Error("Un producto sólo puede ser de un negocio que no sea, a su vez, producto de otro.");
  }
  return n;
}

export function aplicar(l: ListaNegocios, a: AccionNegocios, nuevoId: string): ListaNegocios {
  const existe = (id: string) => {
    const n = l.negocios.find((x) => x.id === id);
    if (!n) throw new Error("Ese negocio ya no existe. Recarga la página.");
    return n;
  };
  if (a.accion === "activar") return { ...l, activo: existe(a.id).id };
  if (a.accion === "borrar") {
    // Sus productos y sus clientes se quedan, por su cuenta.
    const negocios = l.negocios.filter((x) => x.id !== existe(a.id).id).map((x) => (x.empresa === a.id || x.clienteDe === a.id || x.identidad === a.id
      ? { ...x, clienteDe: x.clienteDe === a.id ? undefined : x.clienteDe, empresa: x.empresa === a.id ? undefined : x.empresa, identidad: x.identidad === a.id ? undefined : x.identidad } : x));
    return { activo: l.activo === a.id ? (negocios[0]?.id ?? null) : l.activo, negocios };
  }
  if (a.accion === "identidad") {
    const n = existe(a.id);
    if (a.identidad && l.negocios.some((x) => x.id === a.identidad || x.identidad === n.id) && !identidadesPosibles(l, n.id).some((x) => x.id === a.identidad)) {
      throw new Error("Una marca sólo puede usar la identidad de otra que tenga la suya propia.");
    }
    return { ...l, negocios: l.negocios.map((x) => (x.id === n.id ? { ...x, identidad: a.identidad ?? undefined } : x)) };
  }
  if (a.id === undefined) {
    const n = revisarEmpresa(l, Negocio.parse({ ...a.datos, id: nuevoId }));
    // El recién configurado pasa a ser el que se usa.
    return ListaNegocios.parse({ activo: n.id, negocios: [...l.negocios, n] });
  }
  const antes = existe(a.id);
  const n = revisarEmpresa(l, Negocio.parse({ ...a.datos, id: antes.id, creado: antes.creado, modo: antes.modo, identidad: antes.identidad }));
  return { ...l, negocios: l.negocios.map((x) => (x.id === n.id ? n : x)) };
}
