/**
 * Ajustes del editor visual (GrapesJS) en palabras simples: los grupos del panel «Estilo» y los tamaños de
 * pantalla. Los textos están en los mensajes («invitaciones.disenadorWeb.editor») y llegan por `TextosEditor`,
 * para que salgan en el idioma de la interfaz. Puro: sirve en el navegador.
 */

export const DISPOSITIVOS = [
  { id: "computadora", name: "Computadora", width: "" },
  { id: "tableta", name: "Tableta", width: "768px", widthMedia: "992px" },
  { id: "telefono", name: "Teléfono", width: "390px", widthMedia: "480px" },
] as const;
export type IdDispositivo = (typeof DISPOSITIVOS)[number]["id"];

/** Lo que el editor muestra con sus propias palabras (el árbol que espera GrapesJS en `i18n.messages`). */
export interface MensajesGrapes {
  domComponents: { names: Record<string, string> };
  styleManager: { sectors: Record<"texto" | "fondo" | "tamano" | "espacios" | "distribucion" | "bordes" | "efectos", string> };
  [otro: string]: unknown;
}

/** Los textos del editor en un idioma: los de las opciones del panel «Estilo» y los de GrapesJS. */
export interface TextosEditor {
  letra: { estilo: string; titulos: string; texto: string };
  pesos: Record<"300" | "400" | "500" | "600" | "700" | "800", string>;
  alineacion: Record<"left" | "center" | "right" | "justify", string>;
  mayusculas: { etiqueta: string; none: string; uppercase: string; capitalize: string; lowercase: string };
  ajuste: { etiqueta: string; fill: string; cover: string; contain: string };
  display: Record<"block" | "flex" | "grid" | "inline-block" | "none", string>;
  direccion: Record<"row" | "column" | "row-reverse" | "column-reverse", string>;
  separacion: string;
  grapes: MensajesGrapes;
}

const opciones = (pares: [string, string][]) => pares.map(([id, label]) => ({ id, label }));
const deObjeto = (o: Record<string, string>) => opciones(Object.entries(o));

/** Las letras: las del estilo (variables) primero, después las que trae Geeper. */
export function opcionesLetra(familias: readonly string[], x: TextosEditor) {
  return [
    { id: "", label: x.letra.estilo },
    { id: "var(--titulos)", label: x.letra.titulos },
    { id: "var(--texto)", label: x.letra.texto },
    ...familias.map((f) => ({ id: `"${f}", sans-serif`, label: f })),
  ];
}

/** Los grupos del panel «Estilo», de lo más usado a lo menos. */
export function sectores(familias: readonly string[], x: TextosEditor) {
  const n = x.grapes.styleManager.sectors;
  const m = x.mayusculas;
  return [
    {
      id: "texto",
      name: n.texto,
      open: true,
      properties: [
        { extend: "font-family", options: opcionesLetra(familias, x), default: "" },
        "font-size",
        { extend: "font-weight", options: deObjeto(x.pesos) },
        "color",
        { extend: "text-align", options: deObjeto(x.alineacion) },
        "line-height",
        "letter-spacing",
        { property: "text-transform", type: "select", label: m.etiqueta, default: "none", options: opciones([["none", m.none], ["uppercase", m.uppercase], ["capitalize", m.capitalize], ["lowercase", m.lowercase]]) },
      ],
    },
    { id: "fondo", name: n.fondo, open: false, properties: ["background-color", "background"] },
    { id: "tamano", name: n.tamano, open: false, properties: ["width", "max-width", "min-height", "height", { property: "object-fit", type: "select", label: x.ajuste.etiqueta, default: "fill", options: opciones([["fill", x.ajuste.fill], ["cover", x.ajuste.cover], ["contain", x.ajuste.contain]]) }] },
    { id: "espacios", name: n.espacios, open: false, properties: ["margin", "padding"] },
    {
      id: "distribucion",
      name: n.distribucion,
      open: false,
      properties: [
        { extend: "display", options: deObjeto(x.display) },
        { extend: "flex-direction", options: deObjeto(x.direccion) },
        "flex-wrap",
        "justify-content",
        "align-items",
        { property: "gap", type: "number", label: x.separacion, units: ["px", "rem", "%"], default: "0", min: 0 },
      ],
    },
    { id: "bordes", name: n.bordes, open: false, properties: ["border-radius", "border", "box-shadow"] },
    { id: "efectos", name: n.efectos, open: false, properties: ["opacity", "transition", "transform"] },
  ];
}

/** Lo que GrapesJS muestra con sus propias palabras; lo que falte sale en inglés (rara vez se ve). */
export function mensajesEditor(x: TextosEditor) {
  const { caja, ...nombres } = x.grapes.domComponents.names as Record<string, string> & { caja: string };
  return { ...x.grapes, domComponents: { names: { "": caja, ...nombres } } };
}
