"use client";
/** Crear las muestras de las voces de estudio de un idioma (usa la tarjeta, por la cola) y esperar a que salgan. */
import { useTranslations } from "next-intl";
import { useState } from "react";
import { pedir, postJson } from "./comun";

const CORTADO = ["fallido", "cancelado", "interrumpido"];

export function useMuestrasEstudio(idioma: string, alTerminar: () => void) {
  const t = useTranslations("voces.vocesEstudio");
  const [creando, setCreando] = useState(false);
  const [etapa, setEtapa] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function crear() {
    setError(null);
    setEtapa("");
    setCreando(true);
    try {
      const { trabajo } = await postJson<{ trabajo: string }>("/api/voces/muestras", { idioma });
      for (;;) {
        const e = await pedir<{ estado: string; etapa: string; error: string | null }>(`/api/voces/muestras?trabajo=${trabajo}`);
        if (e.estado === "hecho") break;
        if (CORTADO.includes(e.estado)) throw new Error(e.error ?? t("noSalieron"));
        setEtapa(e.estado === "pendiente" ? t("enEspera") : e.etapa);
        await new Promise((ok) => setTimeout(ok, 4000));
      }
      alTerminar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCreando(false);
    }
  }
  return { creando, etapa, error, crear };
}
