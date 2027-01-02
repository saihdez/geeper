/** Lo que comparten la pantalla y el servidor de «One-shot». */
export const SEGUNDOS_ONE_SHOT = [5, 8, 10] as const;
/** Las largas que se ofrecen con un toque; `duracion` acepta cualquier otra entre los dos topes. */
export const DURACIONES_ONE_SHOT = [15, 30, 60, 180, 300, 600] as const;
export const MIN_ONE_SHOT = 5;
export const MAX_ONE_SHOT = 3600;
/** Lo más largo que se genera de una vez: los cuadros esperan en la memoria hasta el final. */
const TRAMO_ONE_SHOT = 60;
/** Los segundos de cada tramo, parejos: 61 s son 31 y 30, no 60 y 1. */
export function tramosOneShot(segundos: number): number[] {
  const n = Math.ceil(segundos / TRAMO_ONE_SHOT);
  return Array.from({ length: n }, (_, i) => Math.floor(segundos / n) + (i < segundos % n ? 1 : 0));
}
/** Un cálculo, sin medir: 6 min por pasada, y 3 por volver a cargar el modelo en cada tramo. */
export const minutosOneShot = (segundos: number) => {
  const tramos = tramosOneShot(segundos);
  return 5 + 6 * tramos.reduce((s, t) => s + pasadasOneShot(t), 0) + 3 * (tramos.length - 1);
};
/** «90 segundos», «3 min», «1 min 30 s», «1:30», «1 hora» o «90», en segundos; NaN si no se entiende. */
export function segundosDe(texto: string): number {
  const partes = [...texto.toLowerCase().replace(":", "m").matchAll(/(\d+(?:[.,]\d+)?)\s*([hms]?)/g)];
  if (!partes.length) return NaN;
  return Math.round(partes.reduce((s, [, n, u]) => s + Number(n!.replace(",", ".")) * (u === "h" ? 3600 : u === "m" ? 60 : 1), 0));
}
/** Cuántas pasadas de 81 cuadros hacen falta; cada una sigue desde los 4 últimos de la anterior. */
export const pasadasOneShot = (segundos: number) => 1 + Math.max(0, Math.ceil((cuadrosOneShot(segundos) - 81) / 77));
/** A 16 por segundo. «10 segundos» son 157: lo que entra en dos pasadas. */
export const cuadrosOneShot = (segundos: number) => (segundos === 10 ? 157 : segundos * 16 + 1);
/** Tope de letras de cada campo. */
export const TEXTO_ONE_SHOT = 1000;
