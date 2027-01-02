/**
 * Cómo se nombra una pieza de la página para la persona («el título «Panadería Sol»»). Sin dependencias:
 * lo usan el servidor y el diseñador en el navegador.
 */

/** Lo justo de una pieza para nombrarla. */
export interface PiezaNombrable {
  tipo: string;
  tag: string;
  texto?: string;
}

export const corto = (t: string | undefined, n = 40) => {
  const s = (t ?? "").replace(/\s+/g, " ").trim();
  return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s;
};

/** Cómo se llama una pieza para la persona: «el título «Panadería Sol»», «la imagen». */
export function nombrePieza(n: PiezaNombrable | undefined): string {
  if (!n) return "la pieza";
  const texto = corto(n.texto, 32);
  const que = /^h[1-6]$/.test(n.tag)
    ? "el título"
    : n.tipo === "image" || n.tag === "img"
      ? "la imagen"
      : n.tipo === "link" || n.tag === "a"
        ? "el botón o enlace"
        : n.tag === "section"
          ? "la sección"
          : n.tag === "footer"
            ? "el pie de página"
            : n.tag === "header" || n.tag === "nav"
              ? "el menú"
              : n.tipo === "cuenta-regresiva"
                ? "la cuenta regresiva"
                : n.tipo === "text" || n.tag === "p"
                  ? "el texto"
                  : "la pieza";
  return texto ? `${que} «${texto}»` : que;
}

/** «Deshaz eso», «vuelve atrás»: no hace falta preguntarle a la IA. */
export const esDeshacer = (t: string) => /^\s*(deshaz|deshacer|desh[aá]celo|vuelve( como estaba| atr[aá]s)|no me gust[oó],? (deshaz|vuelve))\b/i.test(t);
