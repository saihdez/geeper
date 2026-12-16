"use client";
import { useTranslations } from "next-intl";
import { useCallback } from "react";
import type { Destino } from "@/lib/destinos";

/** El nombre de una sección y las palabras con las que se busca, en el idioma de la interfaz. */
export function useTextoDestino() {
  const t = useTranslations("destinos");
  return useCallback((d: Pick<Destino, "id">) => ({ titulo: t(`${d.id}.titulo`), palabras: t(`${d.id}.palabras`) }), [t]);
}
