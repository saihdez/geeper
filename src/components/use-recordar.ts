"use client";
import { useMemo, useSyncExternalStore } from "react";

/** Lo que se recuerda en este navegador (la vista, el orden, cuántas cosas ver por ventana…). */
export const AVISO_RECORDADO = "geeper-media-recordado";
function suscribirRecordado(avisar: () => void) {
  window.addEventListener(AVISO_RECORDADO, avisar);
  window.addEventListener("storage", avisar);
  return () => {
    window.removeEventListener(AVISO_RECORDADO, avisar);
    window.removeEventListener("storage", avisar);
  };
}
export function useRecordar<T>(clave: string, inicial: T): [T, (v: T) => void] {
  // El texto guardado (estable entre lecturas); se interpreta aparte.
  const crudo = useSyncExternalStore(suscribirRecordado, () => {
    try {
      return localStorage.getItem(clave);
    } catch {
      return null;
    }
  }, () => null);
  const valor = useMemo(() => {
    if (crudo === null) return inicial;
    try {
      return JSON.parse(crudo) as T;
    } catch {
      return inicial;
    }
    // `inicial` es un valor fijo de quien llama.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crudo]);
  const poner = (nuevo: T) => {
    try {
      localStorage.setItem(clave, JSON.stringify(nuevo));
    } catch {
      /* sin almacenamiento: vale para esta visita */
    }
    window.dispatchEvent(new Event(AVISO_RECORDADO));
  };
  return [valor, poner];
}
