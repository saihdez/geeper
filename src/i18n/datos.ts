"use client";
/**
 * Textos de datos que la interfaz muestra en el idioma elegido (nombres y descripciones de listas que arma
 * el servidor o una librería de `src/lib`): la frase entera si es conocida y, si no, cada pedazo
 * («Mujer · inglés británico», «Hombre, grave»).
 */
import { useCallback } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";

export function useFraseDatos() {
  const fr = useFraseServidor();
  return useCallback((texto: string): string => {
    const traducir = (t: string): string => {
      if (!t) return t;
      const entera = fr(t);
      if (entera !== t) return entera;
      const parentesis = /^(.+?) \(([^()]+)\)$/.exec(t);
      if (parentesis) return `${traducir(parentesis[1]!)} (${traducir(parentesis[2]!)})`;
      return t.split(" · ").map((a) => {
        const r = fr(a);
        if (r !== a) return r;
        return a.split(", ").map((x) => fr(x)).join(", ");
      }).join(" · ");
    };
    return traducir(texto);
  }, [fr]);
}

/**
 * «Qué cambié» del diseñador de webs: las frases que arma `src/lib/webs/disenador-ia.ts` (en español, porque
 * también las arma el servidor) dichas en el idioma de la interfaz. Las piezas se nombran como `nombrePieza`.
 */
export function useHechoWeb() {
  const idioma = useLocale();
  const t = useTranslations("invitaciones.hechos");
  const tp = useTranslations("invitaciones.pieza");
  const fr = useFraseDatos();
  return useCallback((h: string): string => {
    if (idioma === "es") return h;
    const pieza = (p: string): string => {
      const m = /^(el título|la imagen|el botón o enlace|la sección|el pie de página|el menú|la cuenta regresiva|el texto|la pieza)(?: «([\s\S]*)»)?$/.exec(p);
      if (!m) return p;
      const que = { "el título": "titulo", "la imagen": "imagen", "el botón o enlace": "enlace", "la sección": "seccion", "el pie de página": "pie", "el menú": "menu", "la cuenta regresiva": "cuenta", "el texto": "texto", "la pieza": "pieza" }[m[1]!]!;
      const base = tp(que as never);
      return m[2] === undefined ? base : tp("conTexto", { que: base, texto: m[2] });
    };
    const donde = (d: string) => (d === "antes de" ? t("antes") : d === "después de" ? t("despues") : t("dentro"));
    const pantalla = (p: string) => (p === " en la computadora" ? t("computadora") : p === " en la tableta" ? t("tableta") : p === " en el teléfono" ? t("telefono") : "");
    const P = "(.+?)";
    const D = "(antes de|después de|dentro de)";
    let m: RegExpExecArray | null;
    if ((m = new RegExp(`^Cambié cómo se ve ${P}( en la computadora| en la tableta| en el teléfono)?\\.$`).exec(h))) return t("estilo", { pieza: pieza(m[1]!), pantalla: pantalla(m[2] ?? "") });
    if ((m = /^Cambié toda la página por «([\s\S]*)»\.$/.exec(h))) return t("pagina", { nombre: fr(m[1]!) });
    if ((m = new RegExp(`^Cambié ${P} por «([\\s\\S]*)»\\.$`).exec(h))) return t("texto", { pieza: pieza(m[1]!), texto: m[2]! });
    if ((m = /^Quité (.+)\.$/.exec(h)) && m[1] !== "el movimiento al bajar") return t("quitar", { pieza: pieza(m[1]!) });
    if ((m = /^Hice una copia de (.+)\.$/.exec(h))) return t("duplicar", { pieza: pieza(m[1]!) });
    if ((m = new RegExp(`^Moví ${P} ${D} (.+)\\.$`).exec(h))) return t("mover", { pieza: pieza(m[1]!), donde: donde(m[2]!), destino: pieza(m[3]!) });
    if ((m = new RegExp(`^Agregué («[\\s\\S]*?»|una pieza nueva)(?: ${D} (.+))?\\.$`).exec(h))) {
      const que = m[1] === "una pieza nueva" ? t("piezaNueva") : `«${fr(m[1]!.slice(1, -1))}»`;
      return m[2] ? t("agregarEn", { que, donde: donde(m[2]), destino: pieza(m[3]!) }) : t("agregar", { que });
    }
    if ((m = /^Rehice (.+)\.$/.exec(h))) return t("reemplazar", { pieza: pieza(m[1]!) });
    if ((m = /^(.+) ahora lleva a ([\s\S]*)\.$/.exec(h))) return t("enlace", { pieza: pieza(m[1]!.charAt(0).toLowerCase() + m[1]!.slice(1)).replace(/^./, (c) => c.toUpperCase()), destino: m[2]! });
    if ((m = /^Puse otra foto en (.+)\.$/.exec(h))) return t("imagen", { pieza: pieza(m[1]!) });
    if (h === "Cambié el estilo de toda la web.") return t("estiloWeb");
    if (h === "Las secciones aparecen con suavidad al bajar.") return t("movSuave");
    if (h === "Las secciones llegan desde el fondo al bajar.") return t("movProfundo");
    if (h === "Quité el movimiento al bajar.") return t("movNinguno");
    return h;
  }, [idioma, t, tp, fr]);
}
