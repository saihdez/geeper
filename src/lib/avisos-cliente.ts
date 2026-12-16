/**
 * Avisos que publica una pantalla mientras se usa (p. ej. Apps: «Se instaló la letra…») para la campana
 * del encabezado. Viven en la memoria de esta ventana: no se guardan.
 */
import type { Aviso } from "./avisos";

let lista: Aviso[] = [];
const oyentes = new Set<() => void>();

export function publicarAviso(a: Pick<Aviso, "tipo" | "texto"> & Partial<Pick<Aviso, "id" | "enlace">>) {
  const aviso: Aviso = { id: a.id ?? `sesion:${Date.now()}:${lista.length}`, tipo: a.tipo, texto: a.texto, enlace: a.enlace ?? null, fecha: new Date().toISOString() };
  lista = [aviso, ...lista.filter((x) => x.id !== aviso.id)].slice(0, 20);
  for (const o of oyentes) o();
}

export const suscribirAvisos = (avisar: () => void) => {
  oyentes.add(avisar);
  return () => void oyentes.delete(avisar);
};
export const avisosPublicados = () => lista;
const VACIA: Aviso[] = [];
export const avisosPublicadosServidor = () => VACIA;
