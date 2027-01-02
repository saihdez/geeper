"use client";
/**
 * Nombres de las listas de Invitaciones en el idioma de la interfaz. Las listas de `src/lib/invitaciones`
 * (tipos, plantillas, efectos…) las usa también el servidor y siguen en español: aquí se buscan por id.
 */
import { useTranslations } from "next-intl";
import { corto, type PiezaNombrable } from "@/lib/webs/disenador-ia-nombres";

export function useCatalogoInvitaciones() {
  const tt = useTranslations("invitaciones.catalogo");
  // Los ids vienen de las listas de src/lib (cadenas sueltas): se comprueban con la prueba de idiomas.
  const t = (clave: string) => tt(clave as never);
  return {
    tipo: (id: string) => t(`tipos.${id}`),
    plantilla: (id: string) => t(`plantillas.${id}.nombre`),
    plantillaDesc: (id: string) => t(`plantillas.${id}.desc`),
    efecto: (id: string) => t(`efectos.${id}`),
    adorno: (id: string) => t(`adornos.${id}`),
    particulas: (id: string) => t(`particulas.${id}`),
    musica: (id: string) => t(`musica.${id}`),
  };
}

/** Nombres de las listas de Webs (secciones, estilos, campos, objetivos y tipos de negocio) por id. */
export function useCatalogoWebs() {
  const tt = useTranslations("invitaciones.catalogoWebs");
  const t = (clave: string) => tt(clave as never);
  return {
    seccion: (id: string) => t(`secciones.${id}`),
    estilo: (id: string) => t(`estilos.${id}.nombre`),
    estiloDesc: (id: string) => t(`estilos.${id}.descripcion`),
    campo: (id: string) => t(`campos.${id}`),
    dibujo: (id: string) => t(`dibujos.${id}`),
    objetivo: (id: string) => t(`objetivos.${id}`),
    negocio: (id: string) => t(`negocios.${id}`),
  };
}

/** Cómo se nombra una pieza de la página en el idioma de la interfaz («el título «Panadería Sol»»). */
export function useNombrePieza() {
  const t = useTranslations("invitaciones.pieza");
  return (n: PiezaNombrable | undefined): string => {
    if (!n) return t("pieza");
    const texto = corto(n.texto, 32);
    const que = /^h[1-6]$/.test(n.tag)
      ? t("titulo")
      : n.tipo === "image" || n.tag === "img"
        ? t("imagen")
        : n.tipo === "link" || n.tag === "a"
          ? t("enlace")
          : n.tag === "section"
            ? t("seccion")
            : n.tag === "footer"
              ? t("pie")
              : n.tag === "header" || n.tag === "nav"
                ? t("menu")
                : n.tipo === "cuenta-regresiva"
                  ? t("cuenta")
                  : n.tipo === "text" || n.tag === "p"
                    ? t("texto")
                    : t("pieza");
    return texto ? t("conTexto", { que, texto }) : que;
  };
}
