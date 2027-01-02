/**
 * «Descubrir» de ShadyAI → Imágenes: los temas (en este orden). Los textos de cada idea están en
 * mensajes/<idioma>/shady-imagenes.json, en `ideas.<tema>` (números 1, 2, 3… con { titulo, pedido }; los árboles de textos no admiten listas de objetos). Sin Node.
 */
export const TEMAS_IDEAS = ["menu", "carteles", "papeleria", "plantas", "interiores", "tipografia", "anuncio", "arte", "animales", "manualidades"] as const;
export type TemaIdea = (typeof TEMAS_IDEAS)[number];

export interface Idea { titulo: string; pedido: string }

/** Lo que haya en la lista (de los textos) como ideas válidas: descarta lo que venga mal armado. */
export function ideasValidas(crudo: unknown): Idea[] {
  const lista = Array.isArray(crudo) ? crudo : crudo && typeof crudo === "object" ? Object.values(crudo) : [];
  return lista.flatMap((x) => {
    const i = x as { titulo?: unknown; pedido?: unknown } | null;
    return i && typeof i.titulo === "string" && typeof i.pedido === "string" && i.titulo.trim() && i.pedido.trim() ? [{ titulo: i.titulo, pedido: i.pedido }] : [];
  });
}

/** Segundos que lleva (de `desde` a `ahora`), nunca negativo. */
export const segundosDesde = (desde: string | null, ahora: number): number => (desde ? Math.max(0, Math.round((ahora - new Date(desde).getTime()) / 1000)) : 0);

/** «45 s» o «2 min 05 s». */
export function textoSegundos(s: number): string {
  const n = Math.max(0, Math.round(s));
  return n < 60 ? `${n} s` : `${Math.floor(n / 60)} min ${String(n % 60).padStart(2, "0")} s`;
}

/** Cuánto suele tardar un pedido (estimado, sin medir): cargar el modelo y unos 20 s por imagen. */
export const segundosEstimados = (cantidad: number): number => 30 + 20 * Math.max(1, cantidad);
