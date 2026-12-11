/** Planos de lanzamiento: qué hay, cuándo conviene cada uno y qué pide. Sin Node: lo usa también la pantalla. */
export const TIPOS_PLANO = ["titulo", "tarjeta", "selector", "rejilla", "barras", "cierre"] as const;
export type TipoPlano = (typeof TIPOS_PLANO)[number];

export interface InfoPlano {
  nombre: string;
  cuando: string;
  /** Etiqueta del campo principal y su ejemplo (el ejemplo nunca entra en el video). */
  titulo: string;
  ejemplo: string;
  puntos?: { etiqueta: string; ejemplo: string; minimo: number; maximo: number };
  /** Cuántas imágenes del video acepta. */
  imagenes?: { minimo: number; maximo: number };
  /** Pide nombre y cifra por barra. */
  datos?: boolean;
}

export const PLANOS: Record<TipoPlano, InfoPlano> = {
  titulo: {
    nombre: "Título que se arma", cuando: "Para empezar: el nombre de tu producto o la promesa, palabra por palabra.",
    titulo: "Frase grande", ejemplo: "Tu agenda sin llamadas",
    puntos: { etiqueta: "Segunda línea (si quieres)", ejemplo: "Para peluquerías", minimo: 0, maximo: 1 },
  },
  tarjeta: {
    nombre: "Tarjeta por partes", cuando: "Para explicar qué incluye: la imagen, el nombre y hasta 3 cosas que hace, una a una.",
    titulo: "Nombre", ejemplo: "Plan para tiendas",
    puntos: { etiqueta: "Qué incluye", ejemplo: "Pedidos por WhatsApp", minimo: 1, maximo: 3 },
    imagenes: { minimo: 0, maximo: 1 },
  },
  selector: {
    nombre: "Elegir una opción", cuando: "Para mostrar que la persona decide: un cursor elige la primera opción de la lista.",
    titulo: "Pregunta", ejemplo: "¿Qué quieres hacer hoy?",
    puntos: { etiqueta: "Opciones (la primera es la que se elige)", ejemplo: "Cobrar", minimo: 2, maximo: 4 },
  },
  rejilla: {
    nombre: "Paneles", cuando: "Para enseñar varias capturas a la vez, una detrás de otra.",
    titulo: "Título", ejemplo: "Todo en un lugar",
    imagenes: { minimo: 2, maximo: 4 },
  },
  barras: {
    nombre: "Barras en cadena", cuando: "Para comparar cifras tuyas y reales. Se ven tal como las escribes.",
    titulo: "Qué se compara", ejemplo: "Minutos para hacer un pedido", datos: true,
  },
  cierre: {
    nombre: "Cierre con tu logo", cuando: "Para terminar: tu logo, la frase y qué hacer ahora.",
    titulo: "Frase final", ejemplo: "Pruébalo esta semana",
    puntos: { etiqueta: "Botón", ejemplo: "Entra a la web", minimo: 0, maximo: 1 },
  },
};
