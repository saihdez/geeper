/** Las categorías de skills de «Plugins», en el orden en que se muestran (sin datos: la usa el navegador). */
export const CATEGORIAS = [
  "video", "tresd", "interfaz", "codigo", "pruebas", "seguridad", "datos", "git", "planear", "ia",
  "escribir", "redes", "negocio", "consola", "bolsa", "otras",
] as const;
export type Categoria = (typeof CATEGORIAS)[number];
