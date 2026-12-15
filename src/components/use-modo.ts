"use client";

/**
 * Geeper muestra siempre todo (lo que antes era «Modo avanzado»: trabajos, imágenes con IA, programas,
 * sistema). El dueño quitó el interruptor el 2026-12-15. Queda la forma de antes para que las pantallas
 * que preguntan sigan igual.
 */
const SIEMPRE: [boolean, (v: boolean) => void] = [true, () => undefined];

export function useModoAvanzado(): [boolean, (v: boolean) => void] {
  return SIEMPRE;
}
