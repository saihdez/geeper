/**
 * Una sola conversación por voz a la vez en toda la página, y cómo pasa de Geeper a un programa: lo que se pidió hablando
 * sigue hablando allá, sin volver a tocar el botón.
 */
const ESPERA_MS = 2 * 60_000;
let activa: (() => void) | null = null;
let hasta = 0;

/** Empieza una conversación: si había otra, se termina (nunca dos micrófonos). */
export function tomarVoz(terminar: () => void) {
  const otra = activa;
  activa = null;
  otra?.();
  activa = terminar;
  hasta = 0;
}
export function soltarVoz(terminar: () => void) {
  if (activa === terminar) activa = null;
}

/** Va a abrirse un programa: la conversación de aquí termina y la de allá la recibe. Sin conversación, no hace nada. */
export function pasarVoz() {
  if (!activa) return;
  activa();
  activa = null;
  hasta = Date.now() + ESPERA_MS;
}

/** ¿Hay una conversación esperando seguir? Se entrega una sola vez. */
export function vozPasada(): boolean {
  const hay = Date.now() < hasta;
  hasta = 0;
  return hay;
}
