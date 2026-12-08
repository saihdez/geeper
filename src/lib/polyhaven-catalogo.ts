/**
 * Poly Haven (polyhaven.com): lugares en 360° (HDRI), texturas y modelos 3D, todos CC0. Lo usan la página y
 * el servidor (sin imports de Node); la descarga está en polyhaven.ts.
 *
 * Sus condiciones de uso de la API piden que la interfaz diga de dónde viene lo que muestra: donde se elige
 * algo de Poly Haven va `CREDITO_POLYHAVEN`.
 */

export const CREDITO_POLYHAVEN = "Lugares de Poly Haven (polyhaven.com), libres para cualquier uso.";

/** Lo que la página necesita de cada recurso. */
export interface RecursoPh {
  id: string;
  nombre: string;
  autores: string[];
  /** Trae fotos tomadas en el mismo lugar (backplates). */
  conFotos: boolean;
  miniatura: string;
}

/** Grupos de lugares: las categorías de Poly Haven que tiene que tener cada uno y las que no. */
export const GRUPOS_LUGAR = [
  { id: "estudio", titulo: "Estudio", texto: "Luz pareja de estudio de fotos.", con: ["studio"], sin: [] },
  { id: "interior", titulo: "Adentro", texto: "Casas, tiendas, salas.", con: ["indoor"], sin: ["studio"] },
  { id: "ciudad", titulo: "Ciudad", texto: "Calles, plazas, edificios.", con: ["urban", "outdoor"], sin: [] },
  { id: "naturaleza", titulo: "Naturaleza", texto: "Campo, bosque, playa.", con: ["nature"], sin: [] },
  { id: "atardecer", titulo: "Atardecer", texto: "Luz cálida y sombras largas.", con: ["sunrise-sunset"], sin: [] },
  { id: "noche", titulo: "Noche", texto: "Luces de la ciudad o la luna.", con: ["night"], sin: [] },
  { id: "cielo", titulo: "Sólo cielo", texto: "Cielo abierto, sin nada alrededor.", con: ["pure skies"], sin: [] },
] as const satisfies readonly { id: string; titulo: string; texto: string; con: readonly string[]; sin: readonly string[] }[];
export type GrupoLugar = (typeof GRUPOS_LUGAR)[number]["id"];

/** Cuántos lugares se muestran por grupo (los más bajados primero). */
export const LUGARES_POR_GRUPO = 36;

/** Ids de Poly Haven: minúsculas, números y guion bajo. */
export const ID_POLYHAVEN = /^[a-z0-9_]{1,80}$/;

export const miniaturaPh = (id: string, ancho = 256) =>
  `https://cdn.polyhaven.com/asset_img/thumbs/${id}.png?width=${ancho}&height=${Math.round(ancho / 2)}`;
