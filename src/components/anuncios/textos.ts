import { useTranslations } from "next-intl";

/** Explicaciones en lenguaje simple para quien nunca hizo anuncios (las muestra el botón «?»): «anuncios.que.<clave>». */
export function useQue() {
  const t = useTranslations("anuncios.que");
  return {
    objetivo: t("objetivo"),
    productoDimerso: t("productoDimerso"),
    gasto: t("gasto"),
    boton: t("boton"),
    oferta: t("oferta"),
    destino: t("destino"),
    audiencia: t("audiencia"),
    categoria: t("categoria"),
    ubicaciones: t("ubicaciones"),
    afirmaciones: t("afirmaciones"),
    plantilla: t("plantilla"),
    gancho: t("gancho"),
    guion: t("guion"),
    cta: t("cta"),
    principal: t("principal"),
    insight: t("insight"),
    promesa: t("promesa"),
    marco: t("marco"),
    hipotesis: t("hipotesis"),
    variable: t("variable"),
    metrica: t("metrica"),
    guardarrailes: t("guardarrailes"),
    tasaBase: t("tasaBase"),
    efecto: t("efecto"),
    volumen: t("volumen"),
    alfa: t("alfa"),
    potencia: t("potencia"),
    unidad: t("unidad"),
    parada: t("parada"),
    resultados: t("resultados"),
    revision: t("revision"),
  };
}

/** Los objetivos de una campaña en palabras simples («anuncios.objetivoSimple.<id>»). */
export type IdObjetivoSimple = "ventas" | "trafico" | "clientes" | "reconocimiento" | "interaccion" | "app";

export function useObjetivoSimple() {
  const t = useTranslations("anuncios.objetivoSimple");
  return (id: IdObjetivoSimple) => ({ titulo: t(`${id}.titulo`), detalle: t(`${id}.detalle`) });
}
