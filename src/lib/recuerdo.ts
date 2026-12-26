/**
 * Lo último que respondió cada dirección, guardado en el navegador. Las pantallas que lo piden pintan eso de
 * entrada y se ponen al día cuando llega la respuesta nueva: así la página se arma de una vez, en su sitio,
 * en lugar de ir entrando por bloques que empujan lo de abajo (un aviso arriba, la lista después…).
 *
 * Sólo para lo que se muestra; nunca para decidir algo (lo decide la respuesta nueva). Lo que pasa de
 * MAX_LETRAS queda sólo en memoria, hasta que se cierre la pestaña.
 */
import { useSyncExternalStore } from "react";

const PREFIJO = "geeper.visto:";
const MAX_LETRAS = 200_000;
const memoria = new Map<string, unknown>();

export function recordado<T>(clave: string): T | null {
  if (memoria.has(clave)) return memoria.get(clave) as T;
  try {
    const texto = window.localStorage.getItem(PREFIJO + clave);
    if (texto === null) return null;
    const valor = JSON.parse(texto) as T;
    memoria.set(clave, valor);
    return valor;
  } catch {
    return null; // sin almacenamiento o con algo ilegible: como si no hubiera nada
  }
}

export function recordar(clave: string, valor: unknown): void {
  memoria.set(clave, valor);
  try {
    const texto = JSON.stringify(valor);
    if (texto.length <= MAX_LETRAS) window.localStorage.setItem(PREFIJO + clave, texto);
    else window.localStorage.removeItem(PREFIJO + clave);
  } catch { /* sin almacenamiento o lleno: queda en memoria */ }
}

const sinAvisos = () => () => {};

/**
 * Lo recordado, para pintar. En el servidor y al hidratar vale null (el servidor no lo conoce); React lo
 * cambia por lo guardado antes del primer cuadro.
 */
export function useRecordado<T>(clave: string | null): T | null {
  return useSyncExternalStore(sinAvisos, () => (clave === null ? null : recordado<T>(clave)), () => null);
}

/** Al fallar una pantalla: lo guardado por una versión anterior puede ser la causa, y volvería a romperla. */
export function olvidarTodo(): void {
  memoria.clear();
  try {
    for (const k of Object.keys(window.localStorage)) if (k.startsWith(PREFIJO)) window.localStorage.removeItem(k);
  } catch { /* sin almacenamiento: no hay nada que olvidar */ }
}
