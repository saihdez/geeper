"use client";
/** Crear las muestras de las voces de estudio de un idioma, o la de una sola voz (usa la tarjeta, por la cola), y esperar a que salgan. */
import { useTranslations } from "next-intl";
import { useState } from "react";
import { pedir, postJson } from "./comun";

const CORTADO = ["fallido", "cancelado", "interrumpido"];

export function useMuestrasEstudio(idioma: string, alTerminar: (ruta?: string, voz?: string) => void) {
  const t = useTranslations("voces.vocesEstudio");
  const [creando, setCreando] = useState(false);
  const [etapa, setEtapa] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function crear(voz?: string) {
    setError(null);
    setEtapa("");
    setCreando(true);
    try {
      const { trabajo, ruta } = await postJson<{ trabajo: string; ruta?: string }>("/api/voces/muestras", { idioma, voz });
      if (ruta) return alTerminar(ruta, voz);
      for (;;) {
        const e = await pedir<{ estado: string; etapa: string; error: string | null; ruta: string | null }>(`/api/voces/muestras?trabajo=${trabajo}`);
        if (e.estado === "hecho") {
          if (voz && !e.ruta) throw new Error(t("noSalieron"));
          return alTerminar(e.ruta ?? undefined, voz);
        }
        if (CORTADO.includes(e.estado)) throw new Error(e.error ?? t("noSalieron"));
        setEtapa(e.estado === "pendiente" ? t("enEspera") : e.etapa);
        await new Promise((ok) => setTimeout(ok, 4000));
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCreando(false);
    }
  }
  return { creando, etapa, error, crear };
}
