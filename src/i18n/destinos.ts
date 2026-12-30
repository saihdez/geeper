"use client";
import { useTranslations } from "next-intl";
import { useCallback, useMemo } from "react";
import { DESTINOS, ACCESOS_DIRECTOS, type AccesoDirecto, type Destino } from "@/lib/destinos";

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

/** Las acciones de navegación conservan el mismo identificador en las dos interfaces. */
export function useNavegacion() {
  const texto = useTextoDestino();
  const t = useTranslations("paleta");
  return useMemo(() => [
    ...DESTINOS.map(d => ({ ruta: d.ruta, ...texto(d) })),
    ...Object.entries(ACCESOS_DIRECTOS).map(([id, ruta]) => ({
      ruta, titulo: t(id as AccesoDirecto), palabras: t(`${id as AccesoDirecto}Palabras`),
    })),
  ].map(d => ({ ...d, grupo: t("irA"), id: `ir:${d.ruta}` })), [texto, t]);
}
