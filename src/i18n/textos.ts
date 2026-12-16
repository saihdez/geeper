"use client";
/**
 * Textos que se arman con datos de una librería compartida con el servidor (que sigue en español): la
 * librería da el dato y aquí se dice en el idioma de la interfaz.
 */
import { useMessages, useTranslations } from "next-intl";
import { useCallback } from "react";
import { duracion, minutosDeEstilo, type EstiloGeneracion } from "@/lib/estilos-generacion";
import { segundos } from "@/lib/formato";
import { datosIntentos, type IntentoPrevio } from "@/lib/intentos";
import type { SetupVideo } from "@/lib/setup-video";
import { ERROR_GENERICO, etapaDe, explicarError, nombreEstado } from "@/lib/textos";

/** Lo que tarda un video, como `tiempoCorto` y `tiempoEstimado` de estilos-generacion.ts. */
export function useTiempos() {
  const t = useTranslations("tiempos");
  const total = useCallback((minutos: number) => {
    const d = duracion(minutos);
    return t("duracion", { tipo: d.tipo, n: d.n });
  }, [t]);
  const corto = useCallback((estilo: EstiloGeneracion, escenas = 6) => {
    const m = minutosDeEstilo(estilo).minutos;
    return m === null ? t("duracion", { tipo: "minutos", n: 3 }) : total(3 + m * escenas);
  }, [t, total]);
  const estimado = useCallback((estilo: EstiloGeneracion | SetupVideo, escenas = 6) => {
    const { minutos, medido } = minutosDeEstilo(estilo);
    if (minutos === null) return t("porTema");
    const porEscena = minutos < 1 ? t("medioMinuto") : t("minutos", { n: minutos });
    return t("estimado", { medido: medido ? "si" : "no", porEscena, total: total(3 + minutos * escenas), escenas });
  }, [t, total]);
  return { corto, estimado };
}

/**
 * Las frases de los pasos de «Nuevo» (guion, imágenes, acabado…), que arman estilos-generacion.ts y
 * setup-video.ts. Una frase que no está en los mensajes («frases») se deja como viene: nombres de modelos.
 */
export function useFrase() {
  const mensajes = useMessages() as { frases?: Record<string, string> };
  return useCallback((texto: string): string => {
    const frases = mensajes.frases ?? {};
    const una = (p: string) => {
      if (frases[p]) return frases[p];
      const minuscula = p.charAt(0).toLocaleLowerCase("es") + p.slice(1);
      const f = frases[minuscula];
      return f ? f.charAt(0).toLocaleUpperCase() + f.slice(1) : p;
    };
    if (frases[texto]) return frases[texto];
    // «A + RIFE → 32 cuadros por segundo» o «Cámara real, grano fino, viñeta»: por partes.
    return texto.split(" → ").map((tramo) => tramo.split(", ").map(una).join(", ")).join(" → ");
  }, [mensajes]);
}

/** El nombre de un estado (trabajo, proyecto, publicación…): «estados.<valor>» o, si no está, el de textos.ts. */
export function useNombreEstado() {
  const mensajes = useMessages() as { estados?: Record<string, string> };
  return useCallback((valor: string) => mensajes.estados?.[valor] ?? nombreEstado(valor), [mensajes]);
}

/** Qué hace un tipo de trabajo («trabajos.tipos», con el punto del tipo como un nivel más). */
export function useNombreTipo() {
  const t = useTranslations("trabajos");
  return useCallback((tipo: string) => {
    const clave = `tipos.${tipo}`;
    return /^\w+\.\w+$/.test(tipo) && t.has(clave as never) ? t(clave as never) : t("tipoOtro");
  }, [t]);
}

/** La etapa de un trabajo en palabras simples, como `etapaSimple` de textos.ts. */
export function useEtapaSimple() {
  const t = useTranslations("trabajos.etapas");
  return useCallback((etapa: string, estado = "corriendo") => {
    const e = etapaDe(etapa, estado);
    return "texto" in e ? e.texto : t(e.clave, { n: e.n === undefined ? "no" : String(e.n) });
  }, [t]);
}

/** El error de un trabajo dicho simple (UX-14): el aviso genérico va en el idioma de la interfaz. */
export function useExplicarError() {
  const t = useTranslations("trabajos");
  return useCallback((error: string | null | undefined) => {
    const r = explicarError(error);
    return r.simple === ERROR_GENERICO ? { ...r, simple: t("errorGenerico") } : r;
  }, [t]);
}

/** «2.º intento (el 1.º falló a los 6 min 36 s)», como `textoIntentos` de intentos.ts. */
export function useTextoIntentos() {
  const t = useTranslations("trabajos");
  return useCallback((anteriores: readonly IntentoPrevio[] | null | undefined) => {
    const d = datosIntentos(anteriores);
    if (!d) return null;
    const cuando = d.segundos !== null ? "tiempo" : d.antes ? "antes" : "no";
    return t("intentos", { intento: d.intento, anterior: d.intento - 1, estado: d.estado, cuando, tiempo: d.segundos === null ? "" : segundos(d.segundos) });
  }, [t]);
}
