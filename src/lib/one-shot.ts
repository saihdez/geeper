/** Lo que comparten la pantalla y el servidor de «One-shot». */
export const SEGUNDOS_ONE_SHOT = [5, 8, 10] as const;
/** Los clips largos (`duracion` en el pedido). */
export const DURACIONES_ONE_SHOT = [15, 30, 60] as const;
/** Cuántas pasadas de 81 cuadros hacen falta; cada una sigue desde los 4 últimos de la anterior. */
export const pasadasOneShot = (segundos: number) => 1 + Math.max(0, Math.ceil((cuadrosOneShot(segundos) - 81) / 77));
/** A 16 por segundo. «10 segundos» son 157: lo que entra en dos pasadas. */
export const cuadrosOneShot = (segundos: number) => (segundos === 10 ? 157 : segundos * 16 + 1);
/** Tope de letras de cada campo. */
export const TEXTO_ONE_SHOT = 1000;
