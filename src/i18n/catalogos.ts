"use client";
/** Ayudas de cliente para los textos de catálogos que arma el servidor (Escenas 3D, Workflows, Juegos…). */
import { useLocale, useTranslations } from "next-intl";
import { useCallback } from "react";
import type { Plantilla3d } from "@/lib/escenas3d-catalogo";
import { useCatalogo3d } from "./escenas";
import { useFraseServidor } from "./textos";

/**
 * El nombre corto de una escena 3D hecha (`tituloDe` de escenas3d.ts) en el idioma de la interfaz: se vuelve a armar
 * con el catálogo traducido; en español, el título guardado. Si el pedido no se puede leer, el título guardado.
 */
export function useTituloEscena3d() {
  const cat = useCatalogo3d();
  const t = useTranslations("escenas.escenas3d");
  const idioma = useLocale();
  return useCallback((c: { titulo: string; pedido: { plantilla: Plantilla3d; personaje?: string; objeto?: string; dialogo?: string; texto?: string } }): string => {
    if (idioma === "es") return c.titulo;
    try {
      const p = c.pedido;
      const nombre = p.plantilla === "personaje"
        ? t("tituloPersonaje", { nombre: cat.personajes.find((x) => x.id === p.personaje)!.titulo })
        : p.plantilla === "objeto"
          ? t("tituloObjeto", { nombre: cat.objetos.find((x) => x.id === p.objeto)!.titulo })
          : cat.plantilla(p.plantilla).nombre;
      const texto = ((p.plantilla === "personaje" ? p.dialogo : p.texto) ?? "").trim().replace(/\s+/g, " ");
      return texto ? `${nombre}: “${texto.length > 40 ? `${texto.slice(0, 39)}…` : texto}”` : nombre;
    } catch {
      return c.titulo;
    }
  }, [cat, t, idioma]);
}

/** Un texto del servidor (error, etapa) en el idioma de la interfaz: un atajo de `useFraseServidor` para errores. */
export function useErrorServidor() {
  const fr = useFraseServidor();
  return useCallback((texto: string | null | undefined) => (texto ? fr(texto, true) : ""), [fr]);
}
