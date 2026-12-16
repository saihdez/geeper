"use client";
/** Ayudas de cliente de Escenas 3D, Workflows y Juegos (textos en `mensajes/<idioma>/escenas.json`). */
import { useTranslations } from "next-intl";
import { useCallback } from "react";
import {
  ACABADOS_3D, AMBIENTES_3D, APARATOS_3D, CALIDADES_3D, COLORES_LOGO, CORTES_3D, ESCENARIOS_3D, ESTILOS_3D, FONDOS_3D, FONDOS_SALIDA_3D,
  FORMATOS_3D, INFO_PLANTILLAS, MOVIMIENTOS_3D, OBJETOS_3D, PALETAS_3D, PERSONAJES_3D, PILAS_3D, SALIDAS_3D, TIPOS_DATOS_3D, type Plantilla3d,
} from "@/lib/escenas3d-catalogo";
import { ADORNOS_3D, SUPERFICIES_3D } from "@/lib/polyhaven-catalogo";

/** Qué decir de un trabajo que espera su turno, como `textoEspera` de motor.tsx pero en el idioma de la interfaz. */
export function useTextoEspera() {
  const t = useTranslations("escenas.espera");
  return useCallback((vivo: boolean | null): string => t(vivo === false ? "enPausa" : "tarjetaOcupada"), [t]);
}

/** Un traductor que acepta claves armadas con datos (`estado.${id}`): los tipos de next-intl sólo dejan claves escritas a mano. */
export interface TraductorLibre {
  (clave: string, valores?: Record<string, string | number>): string;
  tiene(clave: string): boolean;
}

export function libre(t: unknown): TraductorLibre {
  const f = t as ((clave: string, valores?: Record<string, string | number>) => string) & { has(clave: string): boolean };
  const g = ((clave: string, valores?: Record<string, string | number>) => f(clave, valores)) as TraductorLibre;
  g.tiene = (clave) => f.has(clave);
  return g;
}

const lista = <T extends { id: string; titulo: string; texto: string }>(t: TraductorLibre, grupo: string, datos: readonly T[]) =>
  datos.map((o) => ({ ...o, titulo: t(`${grupo}.${o.id}.titulo`), texto: t(`${grupo}.${o.id}.texto`) }));

/**
 * El catálogo de las escenas 3D (`escenas3d-catalogo.ts` y `polyhaven-catalogo.ts`) con sus textos en el idioma de la
 * interfaz: el catálogo da los ids y los datos; el título y la frase de cada opción salen de
 * «escenas.escenas3d.catalogo.<grupo>.<id>».
 */
export function useCatalogo3d() {
  const t = libre(useTranslations("escenas.escenas3d.catalogo"));
  return {
    estilos: lista(t, "estilos", ESTILOS_3D),
    movimientos: lista(t, "movimientos", MOVIMIENTOS_3D),
    fondos: lista(t, "fondos", FONDOS_3D),
    objetos: lista(t, "objetos", OBJETOS_3D),
    personajes: lista(t, "personajes", PERSONAJES_3D),
    aparatos: lista(t, "aparatos", APARATOS_3D),
    pilas: lista(t, "pilas", PILAS_3D),
    tiposDatos: lista(t, "tiposDatos", TIPOS_DATOS_3D),
    salidas: lista(t, "salidas", SALIDAS_3D),
    fondosSalida: lista(t, "fondosSalida", FONDOS_SALIDA_3D),
    coloresLogo: lista(t, "coloresLogo", COLORES_LOGO),
    acabados: lista(t, "acabados", ACABADOS_3D),
    escenarios: lista(t, "escenarios", ESCENARIOS_3D),
    ambientes: lista(t, "ambientes", AMBIENTES_3D),
    cortes: lista(t, "cortes", CORTES_3D),
    calidades: lista(t, "calidades", CALIDADES_3D),
    formatos: lista(t, "formatos", FORMATOS_3D),
    superficies: lista(t, "superficies", SUPERFICIES_3D),
    adornos: lista(t, "adornos", ADORNOS_3D),
    paletas: PALETAS_3D.map((p) => ({ ...p, nombre: t(`paletas.${p.id}`) })),
    /** Lo que dice cada plantilla: nombre, para qué sirve, cómo se llaman sus colores y el texto de ejemplo. */
    plantilla: (id: Plantilla3d) => {
      const p = INFO_PLANTILLAS[id];
      const g = `plantillas.${id}`;
      return {
        ...p,
        nombre: t(`${g}.nombre`),
        para: t(`${g}.para`),
        colores: { principal: t(`${g}.colorPrincipal`), acento: p.colores.acento ? t(`${g}.colorAcento`) : null },
        ejemploTexto: p.ejemploTexto ? t(`${g}.ejemploTexto`) : undefined,
        etiquetaTexto: p.etiquetaTexto ? t(`${g}.etiquetaTexto`) : undefined,
      };
    },
  };
}
