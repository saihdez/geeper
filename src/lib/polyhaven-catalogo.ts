/**
 * Poly Haven (polyhaven.com): lugares en 360° (HDRI), texturas y modelos 3D, todos CC0. Lo usan la página y
 * el servidor (sin imports de Node); la descarga está en polyhaven.ts.
 *
 * Sus condiciones de uso de la API piden que la interfaz diga de dónde viene lo que muestra: donde se elige
 * algo de Poly Haven va `CREDITO_POLYHAVEN`.
 */

export const CREDITO_POLYHAVEN = "Lugares, fotos, texturas y modelos de Poly Haven (polyhaven.com), libres para cualquier uso.";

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

/** Una foto de un lugar: «<lugar>/<foto>» (las fotos se llaman como salieron de la cámara: «DSC_0561»). */
export const FOTO_PH = /^[a-z0-9_]{1,80}\/[\w-]{1,80}$/;
export interface FotoPh {
  /** «<lugar>/<foto>», lo que se guarda en los pedidos. */
  id: string;
  miniatura: string;
}
export const miniaturaFoto = (lugar: string, foto: string, ancho = 320) =>
  `https://cdn.polyhaven.com/asset_img/backplates/${lugar}/${foto}.jpg?width=${ancho}`;
export const miniaturaCuadrada = (id: string, ancho = 160) =>
  `https://cdn.polyhaven.com/asset_img/thumbs/${id}.png?width=${ancho}&height=${ancho}`;

/**
 * De qué es el pedestal de «Tu producto»: el color elegido o una textura real de Poly Haven (1k: el
 * pedestal ocupa poco del cuadro). Lista corta a propósito: las que quedan bien en un pedestal.
 */
export const SUPERFICIES_3D = [
  { id: "color", titulo: "Tu color", texto: "Del color principal que elegiste.", ph: null },
  { id: "madera", titulo: "Madera", texto: "Madera oscura de mesa.", ph: "wood_table_001" },
  { id: "madera_clara", titulo: "Madera clara", texto: "Roble claro.", ph: "oak_veneer_01" },
  { id: "piedra", titulo: "Piedra clara", texto: "Baldosas de mármol beige.", ph: "marble_01" },
  { id: "marmol_oscuro", titulo: "Mármol oscuro", texto: "Gris con vetas.", ph: "grey_cartago_03" },
  { id: "concreto", titulo: "Concreto", texto: "Gris, moderno.", ph: "concrete_floor_02" },
  { id: "terrazo", titulo: "Terrazo", texto: "Piedritas finas, café.", ph: "terrazzo_tiles" },
  { id: "cuero", titulo: "Cuero", texto: "Cuero café.", ph: "brown_leather" },
] as const satisfies readonly { id: string; titulo: string; texto: string; ph: string | null }[];
export type Superficie3d = (typeof SUPERFICIES_3D)[number]["id"];

/**
 * Objetos de verdad a los lados del producto (modelos 3D de Poly Haven). `alto` es la altura con que se
 * ponen, en la escala de la escena (la foto del producto mide 2,4).
 */
export const ADORNOS_3D = [
  { id: "ninguno", titulo: "Nada", texto: "Sólo tu producto.", modelos: [] },
  { id: "plantas", titulo: "Plantas", texto: "Una planta en maceta a cada lado.", modelos: [{ ph: "potted_plant_02", alto: 2.4 }, { ph: "potted_plant_04", alto: 2.0 }] },
  { id: "florero", titulo: "Florero y libros", texto: "Para una mesa de casa u oficina.", modelos: [{ ph: "ceramic_vase_02", alto: 1.4 }, { ph: "book_encyclopedia_set_01", alto: 0.8 }] },
  { id: "frutas", titulo: "Frutas", texto: "Un limón y una manzana: para comida o cosmética.", modelos: [{ ph: "lemon", alto: 0.7 }, { ph: "food_apple_01", alto: 0.75 }] },
  { id: "elegante", titulo: "Elegante", texto: "Un jarrón de bronce y un busto de mármol.", modelos: [{ ph: "brass_vase_03", alto: 1.5 }, { ph: "marble_bust_01", alto: 1.3 }] },
] as const satisfies readonly { id: string; titulo: string; texto: string; modelos: readonly { ph: string; alto: number }[] }[];
export type Adornos3d = (typeof ADORNOS_3D)[number]["id"];
