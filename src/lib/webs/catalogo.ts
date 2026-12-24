/**
 * Las piezas que existen: tipos de sección con sus variantes y campos, objetivos y estilos. La persona
 * (y más adelante la IA) sólo elige de aquí. Puro: sirve en el navegador.
 */
import type { IdPreset } from "../perfil";
import { temaDeAspecto } from "./aspecto";
import type { Datos, IdObjetivo, IdTema, IdTipo, Web } from "./esquema";

/** Lo que se escribe a mano; las imágenes van aparte. */
type Campo = Exclude<keyof Datos, "imagenes" | "telon">;

export interface TipoSeccion {
  nombre: string;
  /** La primera es la de partida. */
  variantes: string[];
  campos: Campo[];
  /** Menú arriba y pie abajo: no se quitan ni se mueven. */
  fija?: boolean;
  /** Todavía no se ofrece en «Agregar sección» (falta cómo poner sus imágenes). */
  oculta?: boolean;
}

export const CATALOGO: Record<IdTipo, TipoSeccion> = {
  menu: { nombre: "Menú", variantes: ["simple", "pantalla"], campos: ["boton"], fija: true },
  portada: { nombre: "Portada", variantes: ["centrada", "lateral"], campos: ["sobretitulo", "titulo", "texto", "boton"] },
  objeto: { nombre: "Objeto que gira", variantes: ["giro"], campos: ["titulo", "texto"], oculta: true },
  beneficios: { nombre: "Beneficios", variantes: ["tarjetas", "lista"], campos: ["sobretitulo", "titulo", "texto", "items"] },
  pasos: { nombre: "Paso a paso", variantes: ["fila", "vertical"], campos: ["sobretitulo", "titulo", "texto", "items"] },
  muestra: { nombre: "Lo que haces, con imagen", variantes: ["alternada"], campos: ["sobretitulo", "titulo", "texto", "items"] },
  detalle: { nombre: "Todo lo que incluye", variantes: ["columnas", "etiquetas"], campos: ["sobretitulo", "titulo", "texto", "items"] },
  precios: { nombre: "Precios", variantes: ["planes"], campos: ["sobretitulo", "titulo", "texto", "boton", "items"] },
  preguntas: { nombre: "Preguntas", variantes: ["plegadas", "abiertas"], campos: ["titulo", "items"] },
  llamado: { nombre: "Llamado a escribir", variantes: ["banda", "tarjeta"], campos: ["titulo", "texto", "boton"] },
  pie: { nombre: "Pie de página", variantes: ["minimo", "columnas"], campos: ["texto"], fija: true },
};

export const ETIQUETAS: Record<Campo, string> = {
  sobretitulo: "Texto pequeño de arriba",
  titulo: "Título",
  texto: "Texto",
  boton: "Texto del botón",
  items: "Puntos",
};

export const NOMBRE_OBJETIVO: Record<IdObjetivo, string> = {
  escriban: "Que me escriban",
  vender: "Vender algo",
  mostrar: "Mostrar mis trabajos",
  lanzamiento: "Anunciar un lanzamiento",
  evento: "Anunciar un evento",
};

export interface Tema {
  nombre: string;
  descripcion: string;
  titulos: string;
  texto: string;
  fondo: string;
  /** Fondo de las tarjetas. */
  superficie: string;
  tinta: string;
  tenue: string;
  borde: string;
  /** Color principal si el negocio no tiene el suyo. */
  acento: string;
  radio: string;
  /** Sólo el de una marca: su botón y su letra mandan sobre el color del negocio. */
  propio?: { boton: string; sobreBoton: string; peso: number; banda: string };
}

export const ESTILOS: Record<IdTema, Tema> = {
  limpio: { nombre: "Limpio", descripcion: "Claro y ordenado", titulos: "DM Sans", texto: "DM Sans", fondo: "#ffffff", superficie: "#f3f4f6", tinta: "#111418", tenue: "#4b5260", borde: "#e2e4e9", acento: "#1d4ed8", radio: "10px" },
  nocturno: { nombre: "Nocturno", descripcion: "Oscuro y moderno", titulos: "Space Grotesk", texto: "Inter", fondo: "#0c0e13", superficie: "#161a22", tinta: "#f2f4f8", tenue: "#a7aebd", borde: "#272d3a", acento: "#5eead4", radio: "4px" },
  calido: { nombre: "Cálido", descripcion: "Crema con letra de revista", titulos: "Playfair Display", texto: "Inter", fondo: "#faf5ec", superficie: "#f1e8d8", tinta: "#2a2118", tenue: "#5f5244", borde: "#e0d3bd", acento: "#9a3b1b", radio: "2px" },
};

/** El estilo con el que se pinta: el de la marca, si la web lo usa. */
export const temaDe = ({ estilo: e }: Pick<Web, "estilo">): Tema => (e.conMarca && e.marca ? temaDeAspecto(e.marca) : ESTILOS[e.tema]);

export function temaRecomendado(preset: IdPreset): IdTema {
  if (preset === "restaurante" || preset === "belleza" || preset === "eventos") return "calido";
  if (preset === "tecnologia" || preset === "creador") return "nocturno";
  return "limpio";
}
