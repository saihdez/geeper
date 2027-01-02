"use client";
/**
 * Ayudas de las pantallas de Configuración, Sistema, Cuentas, Publicar en redes y Mi negocio: lo que se arma
 * con datos de librerías compartidas con el servidor (que siguen en español) y se dice aquí en el idioma de
 * la interfaz. Los textos están en mensajes/<idioma>/ajustes.json.
 */
import { useTranslations } from "next-intl";
import { useCallback } from "react";
import type { PasoNegocio } from "@/lib/avance-negocio";
import { idiomaFormato } from "@/lib/formato";
import type { TipoDato } from "@/lib/memoria";
import type { IdPreset } from "@/lib/perfil";

/** El traductor de un grupo de «ajustes.…» (lo que devuelve `useTranslations`), para pasarlo a funciones puras. */
export type Traductor<N extends Parameters<typeof useTranslations>[0] & string> = ReturnType<typeof useTranslations<N>>;

/** Bytes en palabras: «1,4 GB», «320 MB», «12 KB» (como `bytesLegibles`, con el idioma de la interfaz). */
export function bytesEn(n: number): string {
  // Con «es» (no «es-MX») para que el español siga con coma decimal, como `bytesLegibles`.
  const idioma = idiomaFormato().startsWith("en") ? "en" : "es";
  if (n >= 1e9) return `${(n / 1e9).toLocaleString(idioma, { maximumFractionDigits: 1 })} GB`;
  if (n >= 1e6) return `${Math.round(n / 1e6).toLocaleString(idioma)} MB`;
  if (n >= 1e3) return `${Math.round(n / 1e3).toLocaleString(idioma)} KB`;
  return `${n} bytes`;
}

/** El nombre de la forma de un video («vertical (9:16)»), a partir del formato o del perfil del render. */
export function useNombreForma() {
  const t = useTranslations("ajustes.comun.formas");
  return useCallback((formatoOPerfil: string): string => {
    const clave = { "9:16": "vertical", "shorts-9x16": "vertical", "16:9": "horizontal", "youtube-16x9": "horizontal", "1:1": "cuadrado", "cuadrado-1x1": "cuadrado" }[formatoOPerfil];
    return clave ? t(clave as "vertical") : formatoOPerfil;
  }, [t]);
}

/** Los nombres de los tipos de negocio, los pasos de «Mi negocio» y los tipos de dato, que las librerías guardan en español. */
export function useTextoNegocio() {
  const presets = useTranslations("ajustes.negocio.presets");
  const pasos = useTranslations("ajustes.negocio.pasos");
  const tipos = useTranslations("ajustes.negocio.tiposDato");
  return {
    preset: (id: IdPreset) => presets(`${id}.nombre`),
    queEs: (id: IdPreset) => presets(`${id}.que`),
    paso: (id: PasoNegocio) => ({ nombre: pasos(`${id}.nombre`), para: pasos(`${id}.para`) }),
    tipoDato: (id: TipoDato) => tipos(id),
  };
}
