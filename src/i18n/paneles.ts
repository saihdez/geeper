"use client";
import { useCallback } from "react";
import { useTranslations } from "next-intl";

/** Qué decir de un trabajo que espera su turno (como `textoEspera` de motor.tsx, en el idioma de la interfaz). */
export function useTextoEspera() {
  const t = useTranslations("paneles.comun");
  return useCallback((vivo: boolean | null): string => (vivo === false ? t("enEsperaPausa") : t("enEspera")), [t]);
}

/**
 * Un texto cuyo id viene de datos (un efecto del catálogo, un grupo…) y quizá no tiene mensaje:
 * `traducir("efecto.fogata", "Fogata")` devuelve el mensaje de «paneles.<ns>.efecto.fogata» o el valor de reserva.
 */
export function useDinamico(ns: string) {
  const t = useTranslations(`paneles.${ns}` as never) as unknown as { (clave: string): string; has: (clave: string) => boolean };
  return useCallback((clave: string, reserva: string): string => (t.has(clave) ? t(clave) : reserva), [t]);
}
