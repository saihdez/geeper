/**
 * «Mis negocios»: varios perfiles de «Tu negocio» y cuál está en uso. Los formularios siguen leyendo
 * «el perfil» (perfil.ts): es el del negocio activo. Pura: sin disco ni red (perfil-disco.ts guarda en
 * la PC y perfil-cliente.ts en el navegador, en la web).
 */
import { z } from "zod";
import { PerfilNegocio } from "./perfil";

export const Negocio = PerfilNegocio.extend({ id: z.string().min(1).max(60) });
export type Negocio = z.infer<typeof Negocio>;

export const ListaNegocios = z.object({ activo: z.string().nullable(), negocios: z.array(Negocio).max(50) });
export type ListaNegocios = z.infer<typeof ListaNegocios>;

export const AccionNegocios = z.discriminatedUnion("accion", [
  // Sin `id` es uno nuevo; con él, los datos reemplazan a los que había (lo que se borró, se borra).
  z.object({ accion: z.literal("guardar"), id: z.string().optional(), datos: z.record(z.string(), z.unknown()) }),
  z.object({ accion: z.literal("activar"), id: z.string() }),
  z.object({ accion: z.literal("borrar"), id: z.string() }),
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

export function aplicar(l: ListaNegocios, a: AccionNegocios, nuevoId: string): ListaNegocios {
  const existe = (id: string) => {
    const n = l.negocios.find((x) => x.id === id);
    if (!n) throw new Error("Ese negocio ya no existe. Recarga la página.");
    return n;
  };
  if (a.accion === "activar") return { ...l, activo: existe(a.id).id };
  if (a.accion === "borrar") {
    const negocios = l.negocios.filter((x) => x.id !== existe(a.id).id);
    return { activo: l.activo === a.id ? (negocios[0]?.id ?? null) : l.activo, negocios };
  }
  if (a.id === undefined) {
    const n = Negocio.parse({ ...a.datos, id: nuevoId });
    // El recién configurado pasa a ser el que se usa.
    return ListaNegocios.parse({ activo: n.id, negocios: [...l.negocios, n] });
  }
  const antes = existe(a.id);
  const n = Negocio.parse({ ...a.datos, id: antes.id, creado: antes.creado, modo: antes.modo });
  return { ...l, negocios: l.negocios.map((x) => (x.id === n.id ? n : x)) };
}
