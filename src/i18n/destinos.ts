"use client";
import { useTranslations } from "next-intl";
import { useCallback } from "react";
import type { Destino } from "@/lib/destinos";

/** El nombre de una sección y las palabras con las que se busca, en el idioma de la interfaz. */
export function useTextoDestino() {
  const t = useTranslations("destinos");
  return useCallback((d: Pick<Destino, "id">) => ({ titulo: t(`${d.id}.titulo`), palabras: t(`${d.id}.palabras`) }), [t]);
}

/** Cómo se llama una entrada en el menú y en la portada: su nombre, o el de lo que reúne («3D»). */
export function useNombreEnMenu() {
  const t = useTranslations("barra");
  const texto = useTextoDestino();
  return (d: Pick<Destino, "id" | "enMenu">) => (d.enMenu ? t(d.enMenu) : texto(d).titulo);
}
