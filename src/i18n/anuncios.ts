"use client";
/**
 * Los nombres del catálogo de Anuncios (src/lib/anuncios/catalogo.ts, que comparte el servidor y sigue en
 * español) en el idioma de la interfaz: «anuncios.catalogo.<grupo>.<id>».
 */
import { useTranslations } from "next-intl";
import { useCallback } from "react";
import type { IdSeccion } from "@/lib/paquetes/secciones";

export type IdMarco = "aida" | "pas" | "bab" | "4p" | "fab" | "historia";

export type IdObjetivo = "reconocimiento" | "trafico" | "interaccion" | "clientes" | "ventas" | "app";
export type IdCategoria =
  | "ninguna" | "salud" | "finanzas" | "vivienda" | "empleo" | "alcohol" | "apuestas" | "politica" | "menores" | "citas" | "cripto" | "suscripciones" | "otra";
export type IdUbicacion =
  | "youtube-shorts" | "youtube-instream" | "tiktok-infeed" | "instagram-reels" | "instagram-stories" | "instagram-feed"
  | "facebook-reels" | "facebook-stories" | "facebook-feed" | "linkedin-video";
export type IdVariable = "gancho" | "oferta" | "cta" | "formato" | "voz" | "plantilla" | "otra";
export type IdUnidad = "usuario" | "geo" | "campana";
export type IdProducto = "farol" | "booka" | "delfin";

/** El botón del anuncio se guarda con su texto en español; este es su id en los mensajes. */
const ID_BOTON: Record<string, "masInfo" | "comprar" | "registrarte" | "descargar" | "reservar" | "contactar" | "verMas" | "suscribirte" | "instalar"> = {
  "Más información": "masInfo", Comprar: "comprar", Registrarte: "registrarte", Descargar: "descargar", Reservar: "reservar",
  Contactar: "contactar", "Ver más": "verMas", Suscribirte: "suscribirte", Instalar: "instalar",
};

export function useCatalogoAnuncios() {
  const t = useTranslations("anuncios.catalogo");
  /** Una clave que no está en el catálogo (datos viejos) se muestra tal cual. */
  const ubicacion = useCallback((id: string) => (t.has(`ubicaciones.${id}` as never) ? t(`ubicaciones.${id as IdUbicacion}`) : id), [t]);
  const marco = useCallback(
    (id: IdMarco, preguntas: number) => ({
      nombre: t(`marcos.${id}.nombre`),
      preguntas: Array.from({ length: preguntas }, (_, i) => t(`marcos.${id}.p${i + 1}` as never)),
      riesgos: t(`marcos.${id}.riesgos`),
    }),
    [t],
  );
  return {
    ubicacion,
    objetivo: (id: IdObjetivo) => t(`objetivos.${id}`),
    categoria: (id: IdCategoria) => t(`categorias.${id}`),
    producto: (id: IdProducto) => t(`productos.${id}`),
    variable: (id: IdVariable) => t(`variables.${id}`),
    unidad: (id: IdUnidad) => t(`unidades.${id}`),
    boton: (texto: string) => { const id = ID_BOTON[texto]; return id ? t(`botones.${id}`) : texto; },
    seccion: (id: IdSeccion) => ({ nombre: t(`secciones.${id}.nombre`), que: t(`secciones.${id}.que`) }),
    ninguno: t("marcos.ninguno.nombre"),
    marco,
  };
}
