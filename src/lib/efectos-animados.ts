/**
 * Efectos animados en pixel art (`efectos-animados/`, de PixelFX, MIT). Cálculo puro, sin Node: lo usan
 * el compilador y la vista previa del panel, así el cuadro que se ve es el que sale.
 */
import catalogo from "../../efectos-animados/catalogo.json";

export type EfectoAnimado = (typeof catalogo.efectos)[number];
export const EFECTOS_ANIMADOS: readonly EfectoAnimado[] = catalogo.efectos;
export const efectoAnimado = (id: string): EfectoAnimado | undefined => EFECTOS_ANIMADOS.find((e) => e.id === id);

export const GRUPOS_ANIMADOS = { fuego: "Fuego", explosiones: "Explosiones", magia: "Magia", rayos: "Rayos", clima: "Clima", celebrar: "Celebrar" } as const;

/** Ancho como fracción del cuadro; «cubrir» llena todo el cuadro. */
export const TAMANOS = { chico: 0.35, medio: 0.6, grande: 1, cubrir: null } as const;
export type Tamano = keyof typeof TAMANOS;

/** Cuadro de la hoja que toca `t` segundos después de aparecer. Sin bucle, se queda en el último. */
export function cuadroEn(e: Pick<EfectoAnimado, "fps" | "cuadros" | "bucle">, t: number): number {
  const i = Math.max(0, Math.floor(t * e.fps + 1e-6));
  return e.bucle ? i % e.cuadros : Math.min(i, e.cuadros - 1);
}

/** Cuánto dura en pantalla si no se pide otra cosa: un bucle, 4 s; los demás, una pasada. */
export const duracionNatural = (e: EfectoAnimado): number => (e.bucle ? 4 : +(e.cuadros / e.fps).toFixed(2));

/** Dónde se dibuja un cuadro dentro del video (px). `x` e `y` son el centro, de 0 a 1. */
export function cajaAnimado(e: Pick<EfectoAnimado, "ancho" | "alto">, tamano: Tamano, x: number, y: number, W: number, H: number) {
  const parte = TAMANOS[tamano];
  const escala = parte === null ? Math.max(W / e.ancho, H / e.alto) : (W * parte) / e.ancho;
  const w = e.ancho * escala;
  const h = e.alto * escala;
  const cx = parte === null ? W / 2 : x * W;
  const cy = parte === null ? H / 2 : y * H;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

/** Columna y fila de un cuadro dentro de la hoja. */
export const celda = (e: Pick<EfectoAnimado, "columnas">, cuadro: number) => ({ col: cuadro % e.columnas, fila: Math.floor(cuadro / e.columnas) });
