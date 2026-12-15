/**
 * Ajustes del editor visual (GrapesJS) en palabras simples: textos en español con tuteo, los grupos del
 * panel «Estilo» y los tamaños de pantalla. Puro: sirve en el navegador.
 */

export const DISPOSITIVOS = [
  { id: "computadora", name: "Computadora", width: "" },
  { id: "tableta", name: "Tableta", width: "768px", widthMedia: "992px" },
  { id: "telefono", name: "Teléfono", width: "390px", widthMedia: "480px" },
] as const;
export type IdDispositivo = (typeof DISPOSITIVOS)[number]["id"];

const opciones = (pares: [string, string][]) => pares.map(([id, label]) => ({ id, label }));

/** Las letras: las del estilo (variables) primero, después las que trae Geeper. */
export function opcionesLetra(familias: readonly string[]) {
  return [
    { id: "", label: "La del estilo" },
    { id: "var(--titulos)", label: "Letra de los títulos" },
    { id: "var(--texto)", label: "Letra del texto" },
    ...familias.map((f) => ({ id: `"${f}", sans-serif`, label: f })),
  ];
}

/** Los grupos del panel «Estilo», de lo más usado a lo menos. */
export function sectores(familias: readonly string[]) {
  return [
    {
      id: "texto",
      name: "Texto",
      open: true,
      properties: [
        { extend: "font-family", options: opcionesLetra(familias), default: "" },
        "font-size",
        { extend: "font-weight", options: opciones([["300", "Fina"], ["400", "Normal"], ["500", "Media"], ["600", "Seminegrita"], ["700", "Negrita"], ["800", "Muy negrita"]]) },
        "color",
        { extend: "text-align", options: opciones([["left", "Izquierda"], ["center", "Centro"], ["right", "Derecha"], ["justify", "Justificado"]]) },
        "line-height",
        "letter-spacing",
        { property: "text-transform", type: "select", label: "Mayúsculas", default: "none", options: opciones([["none", "Como está"], ["uppercase", "TODO MAYÚSCULAS"], ["capitalize", "Cada Palabra"], ["lowercase", "minúsculas"]]) },
      ],
    },
    { id: "fondo", name: "Fondo", open: false, properties: ["background-color", "background"] },
    { id: "tamano", name: "Tamaño", open: false, properties: ["width", "max-width", "min-height", "height", { property: "object-fit", type: "select", label: "Imagen dentro del cuadro", default: "fill", options: opciones([["fill", "Estirada"], ["cover", "Llena el cuadro"], ["contain", "Entera"]]) }] },
    { id: "espacios", name: "Espacios", open: false, properties: ["margin", "padding"] },
    {
      id: "distribucion",
      name: "Distribución",
      open: false,
      properties: [
        { extend: "display", options: opciones([["block", "Uno debajo de otro"], ["flex", "En fila (flex)"], ["grid", "En cuadrícula"], ["inline-block", "En línea"], ["none", "Oculto"]]) },
        { extend: "flex-direction", options: opciones([["row", "En fila"], ["column", "En columna"], ["row-reverse", "Fila al revés"], ["column-reverse", "Columna al revés"]]) },
        "flex-wrap",
        "justify-content",
        "align-items",
        { property: "gap", type: "number", label: "Separación", units: ["px", "rem", "%"], default: "0", min: 0 },
      ],
    },
    { id: "bordes", name: "Bordes y sombra", open: false, properties: ["border-radius", "border", "box-shadow"] },
    { id: "efectos", name: "Efectos", open: false, properties: ["opacity", "transition", "transform"] },
  ];
}

/** Lo que el editor muestra con sus propias palabras. Lo que falte sale en inglés (rara vez se ve). */
export const MENSAJES_ES = {
  assetManager: {
    addButton: "Agregar imagen",
    inputPlh: "Pega la dirección de una imagen",
    modalTitle: "Elige una imagen",
    uploadTitle: "Arrastra tus imágenes aquí o haz clic para elegirlas",
  },
  domComponents: {
    names: {
      "": "Caja",
      wrapper: "Página",
      text: "Texto",
      comment: "Comentario",
      image: "Imagen",
      video: "Video",
      label: "Etiqueta",
      link: "Enlace",
      map: "Mapa",
      table: "Tabla",
      row: "Fila",
      cell: "Celda",
      section: "Sección",
    },
  },
  selectorManager: {
    label: "Clases",
    selected: "Elegido",
    emptyState: "Normal",
    states: { hover: "Al pasar el ratón", active: "Al tocar", "nth-of-type(2n)": "Uno sí, uno no" },
  },
  styleManager: {
    empty: "Toca algo de la página para cambiar cómo se ve.",
    layer: "Capa",
    fileButton: "Imágenes",
    sectors: { texto: "Texto", fondo: "Fondo", tamano: "Tamaño", espacios: "Espacios", distribucion: "Distribución", bordes: "Bordes y sombra", efectos: "Efectos" },
    properties: {
      "font-family": "Letra",
      "font-size": "Tamaño de letra",
      "font-weight": "Grosor",
      color: "Color",
      "text-align": "Alineación",
      "line-height": "Alto de línea",
      "letter-spacing": "Espacio entre letras",
      "background-color": "Color de fondo",
      background: "Imagen o degradado",
      width: "Ancho",
      "max-width": "Ancho máximo",
      "min-height": "Alto mínimo",
      height: "Alto",
      margin: "Espacio por fuera",
      "margin-top": "Arriba",
      "margin-right": "Derecha",
      "margin-bottom": "Abajo",
      "margin-left": "Izquierda",
      padding: "Espacio por dentro",
      "padding-top": "Arriba",
      "padding-right": "Derecha",
      "padding-bottom": "Abajo",
      "padding-left": "Izquierda",
      display: "Cómo se acomoda",
      "flex-direction": "Dirección",
      "flex-wrap": "Pasar a otra línea",
      "justify-content": "Repartir a lo largo",
      "align-items": "Alinear a lo alto",
      "border-radius": "Esquinas redondeadas",
      "border-top-left-radius": "Arriba a la izquierda",
      "border-top-right-radius": "Arriba a la derecha",
      "border-bottom-right-radius": "Abajo a la derecha",
      "border-bottom-left-radius": "Abajo a la izquierda",
      border: "Borde",
      "border-width": "Grosor",
      "border-style": "Tipo",
      "border-color": "Color",
      "box-shadow": "Sombra",
      "box-shadow-h": "Horizontal",
      "box-shadow-v": "Vertical",
      "box-shadow-blur": "Difuminado",
      "box-shadow-spread": "Tamaño",
      "box-shadow-color": "Color",
      "box-shadow-type": "Tipo",
      opacity: "Transparencia",
      transition: "Animación al cambiar",
      "transition-property": "Qué cambia",
      "transition-duration": "Duración",
      "transition-timing-function": "Curva",
      transform: "Girar o escalar",
    },
  },
  traitManager: {
    empty: "Toca algo de la página para ver sus ajustes.",
    label: "Ajustes",
    traits: {
      labels: { id: "Nombre interno", alt: "Descripción de la imagen", title: "Texto al pasar el ratón", href: "Lleva a", target: "Abrir en", address: "Dirección", src: "Dirección del video", provider: "De dónde es", autoplay: "Empieza solo", loop: "Se repite", controls: "Con controles" },
      attributes: { href: { placeholder: "https://… o #seccion" }, alt: { placeholder: "Qué se ve en la imagen" } },
      options: { target: { false: "La misma pestaña", _blank: "Otra pestaña" } },
    },
  },
  deviceManager: { device: "Pantalla", devices: { computadora: "Computadora", tableta: "Tableta", telefono: "Teléfono" } },
};
