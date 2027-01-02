/**
 * «Elementos»: una persona, un producto o un lugar que se guarda una vez, con sus fotos, y se elige al crear. Lo
 * que comparten la pantalla y el servidor. Los avatares entran solos como personas (`av_<id>`).
 */
export const TIPOS_ELEMENTO = ["producto", "lugar", "persona"] as const;
export type TipoElemento = (typeof TIPOS_ELEMENTO)[number];
/** Lo que acepta Qwen Edit en un pedido, entre todos los elementos. */
export const MAX_FOTOS_ELEMENTO = 3;
export const MAX_ELEMENTOS = 3;
export const MAX_NOMBRE_ELEMENTO = 60;
export const MAX_DETALLE_ELEMENTO = 200;
export const ES_ELEMENTO = /^(el_[a-f0-9]{16}|av_[a-z0-9-]{1,80})$/;

export interface ElementoVisto {
  id: string;
  tipo: TipoElemento;
  nombre: string;
  detalle: string;
  /** Las fotos guardadas (tokens); vacío en un avatar. */
  fotos: string[];
  miniatura: string;
  /** Una persona real: no sale en «One-shot». */
  real: boolean;
  negocioId?: string | null;
}

/** Lo que el modelo necesita saber de cada uno: qué es y cuántas de las fotos son suyas. */
export interface GrupoElemento { tipo: TipoElemento; nombre: string; detalle: string; fotos: number }

/** Cuántas fotos lleva cada elemento sin pasar del tope: primero una de cada uno, después las que sobren en orden. */
export function repartirFotos(tienen: number[], tope = MAX_FOTOS_ELEMENTO): number[] {
  const van = tienen.map(() => 0);
  let quedan = tope;
  for (let vuelta = 0; quedan > 0 && van.some((v, i) => v < tienen[i]!); vuelta++)
    for (const [i, hay] of tienen.entries()) if (quedan > 0 && van[i] === vuelta && hay > vuelta) { van[i]!++; quedan--; }
  return van;
}

const QUE = { persona: "the person", producto: "the product", lugar: "the place" } as const;
const CUIDA = {
  persona: "Keep the same face, hairstyle, age and identity of the person",
  producto: "Keep exactly the same shape, proportions, colors, materials, label and logo of the product",
  lugar: "The scene happens in that same place, with its same architecture, furniture and light",
} as const;
const limpio = (s: string) => s.replace(/["“”«»\s]+/g, " ").trim().replace(/[.\s]+$/, "");

/** La escena pedida, diciendo qué hay en cada foto de referencia y qué no puede cambiar. */
export function promptConElementos(escena: string, grupos: GrupoElemento[]): string {
  let n = 0;
  const quien = grupos.map((g) => {
    const cuales = Array.from({ length: g.fotos }, () => `Picture ${++n}`);
    return `${cuales.join(" and ")} ${cuales.length > 1 ? "show" : "shows"} ${QUE[g.tipo]} "${limpio(g.nombre)}"${g.detalle ? ` (${limpio(g.detalle)})` : ""}`;
  });
  return [
    ...quien,
    `Create one single new picture, not a collage: ${escena.trim().replace(/[.\s]+$/, "")}`,
    ...[...new Set(grupos.map((g) => CUIDA[g.tipo]))],
    "Natural light and shadows that match the scene, no watermark",
  ].join(". ");
}
