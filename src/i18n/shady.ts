"use client";
/**
 * Textos de ShadyAI que arma una librería compartida con el servidor (src/servicios/shady/, que sigue en español):
 * la librería da el dato y aquí se dice en el idioma de la interfaz.
 */
import { useLocale, useTranslations } from "next-intl";
import { useCallback } from "react";
import { TOPE_MENSAJE } from "@/servicios/shady/charla";
import type { NOMBRE_MOTOR } from "@/servicios/shady/texto";

/** Id de un modelo de ShadyAI con nombre propio en los mensajes («motores.<id>»). */
export type IdMotor = keyof typeof NOMBRE_MOTOR | "auto-nube" | "auto-local";

const ERROR_CONTEXTO = /context|too long|exceed|maximum.*tokens|tokens.*maximum/i;

/** El nombre de un modelo fijo: «Automático: Nemotron Ultra», «Claude Code con Opus»… */
export function useNombreMotor() {
  const t = useTranslations("shady.motores");
  return useCallback((id: IdMotor) => t(id), [t]);
}

/** Lo que dice la espera, el aviso de mensaje largo y los errores legibles de la charla. */
export function useTextosCharla() {
  const t = useTranslations("shady");
  const locale = useLocale();
  const espera = useCallback((n: number, local: boolean) => {
    if (local && n >= 15) return t("espera.local", { n });
    if (n >= 45) return t("espera.larga", { n });
    return t("espera.segundos", { n });
  }, [t]);
  const mensajeLargo = useCallback((mensaje: string, limite = TOPE_MENSAJE): string | null => {
    const tope = Math.min(TOPE_MENSAJE, limite);
    if (mensaje.length <= tope) return null;
    return t("charlaTexto.mensajeLargo", { letras: mensaje.length.toLocaleString(locale), tope: tope.toLocaleString(locale) });
  }, [t, locale]);
  const errorLegible = useCallback((mensaje: string): string => (ERROR_CONTEXTO.test(mensaje) ? t("charlaTexto.contextoLargo") : mensaje), [t]);
  return { espera, mensajeLargo, errorLegible };
}
