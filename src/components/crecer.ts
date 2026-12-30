import { flushSync } from "react-dom";

/**
 * Elemento compartido: `desde` se transforma en `hacia` mientras `cambiar` pone la pantalla nueva (una miniatura
 * que crece hasta ser la imagen de su ventana, y de vuelta). `hacia` se busca después del cambio, porque suele
 * nacer con él. Con movimiento reducido, sin soporte o con la miniatura todavía sin cargar, sólo cambia.
 */
export function crecer(desde: HTMLImageElement | null, cambiar: () => void, hacia: () => HTMLImageElement | null) {
  if (!desde?.complete || !document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return cambiar();
  let llegada: HTMLImageElement | null = null;
  desde.style.viewTransitionName = "crece";
  const paso = document.startViewTransition(async () => {
    desde.style.viewTransitionName = "";
    flushSync(cambiar);
    llegada = hacia();
    if (!llegada) return;
    llegada.style.viewTransitionName = "crece";
    // Sin esto podría crecer hacia una imagen vacía. La página está quieta mientras espera: poco.
    await Promise.race([llegada.decode().catch(() => {}), new Promise((ya) => setTimeout(ya, 150))]);
  });
  const limpiar = () => { if (llegada) llegada.style.viewTransitionName = ""; };
  // Otra transición encima corta ésta: el cambio ya está hecho.
  paso.ready.catch(() => {});
  paso.finished.then(limpiar, limpiar);
}
