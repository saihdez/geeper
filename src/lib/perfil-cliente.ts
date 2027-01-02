/**
 * El perfil y «Mis negocios» vistos desde el navegador: en la app, por /api/perfil y /api/negocios; en la
 * web, guardados en el navegador.
 */
import { ES_WEB } from "./web";
import { PerfilNegocio } from "./perfil";
import type { PerfilEnUso } from "./presets";
import { aplicar, guardarEnActivo, ListaNegocios, listaDesdePerfil, negocioActivo, SIN_NEGOCIOS, type AccionNegocios } from "./negocios";

/** La lista de negocios cambió. Si la conocemos, los selectores la reciben en el mismo aviso. */
export const AL_CAMBIAR_NEGOCIOS = "geeper-negocios";

const CLAVE = "geeper.perfil";
const CLAVE_LISTA = "geeper.negocios";

function guardado<T>(clave: string, esquema: { safeParse: (v: unknown) => { success: true; data: T } | { success: false } }): T | null {
  try {
    const r = esquema.safeParse(JSON.parse(window.localStorage.getItem(clave) ?? "null"));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

const listaWeb = () => guardado(CLAVE_LISTA, ListaNegocios) ?? listaDesdePerfil(guardado(CLAVE, PerfilNegocio));

function guardarListaWeb(l: ListaNegocios) {
  window.localStorage.setItem(CLAVE_LISTA, JSON.stringify(l));
  const activo = negocioActivo(l);
  if (activo) window.localStorage.setItem(CLAVE, JSON.stringify(PerfilNegocio.parse(activo)));
  else window.localStorage.removeItem(CLAVE);
}

async function pedirApi(url: string, init?: RequestInit): Promise<{ perfil?: unknown; lista?: unknown; estilo?: unknown }> {
  const r = await fetch(url, { cache: "no-store", ...init });
  const d = (await r.json().catch(() => ({}))) as { perfil?: unknown; lista?: unknown; estilo?: unknown; error?: string };
  if (!r.ok) throw new Error(d.error ?? "No se pudo guardar. Prueba otra vez.");
  return d;
}
const conJson = (method: string, cuerpo: unknown) => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo) });

const conEstilo = (p: PerfilNegocio, estilo: unknown): PerfilEnUso => (typeof estilo === "string" ? { ...p, slugEstilo: estilo } : p);

export async function cargarPerfil(): Promise<PerfilEnUso | null> {
  if (ES_WEB) {
    const n = negocioActivo(listaWeb());
    return n ? PerfilNegocio.parse(n) : null;
  }
  const d = await pedirApi("/api/perfil").catch(() => null);
  const p = PerfilNegocio.safeParse(d?.perfil);
  return p.success ? conEstilo(p.data, d?.estilo) : null;
}

export async function guardarPerfilCliente(cambios: Partial<PerfilNegocio>): Promise<PerfilEnUso> {
  let perfil: PerfilEnUso;
  if (ES_WEB) {
    const l = guardarEnActivo(listaWeb(), cambios, crypto.randomUUID());
    guardarListaWeb(l);
    perfil = PerfilNegocio.parse(negocioActivo(l));
  } else {
    const d = await pedirApi("/api/perfil", conJson("PUT", cambios));
    perfil = conEstilo(PerfilNegocio.parse(d.perfil), d.estilo);
  }
  window.dispatchEvent(new Event(AL_CAMBIAR_NEGOCIOS));
  return perfil;
}

export async function cargarNegocios(): Promise<ListaNegocios> {
  if (ES_WEB) return listaWeb();
  const r = ListaNegocios.safeParse((await pedirApi("/api/negocios")).lista);
  return r.success ? r.data : SIN_NEGOCIOS;
}

export async function cambiarNegociosCliente(a: AccionNegocios): Promise<ListaNegocios> {
  let lista: ListaNegocios;
  if (ES_WEB) {
    lista = aplicar(listaWeb(), a, crypto.randomUUID());
    guardarListaWeb(lista);
  } else {
    lista = ListaNegocios.parse((await pedirApi("/api/negocios", conJson("POST", a))).lista);
  }
  window.dispatchEvent(new CustomEvent(AL_CAMBIAR_NEGOCIOS, { detail: lista }));
  return lista;
}
