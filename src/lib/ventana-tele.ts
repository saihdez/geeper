/** La ventana donde se ve la tele: sin pestañas, con la forma de la tele y lo más grande que quepa en esta pantalla. */

/** Alto de la franja de botones de `/tv/tele`: va debajo de la imagen, para no taparla. */
export const FRANJA_TELE = 68;
/** Lo que la ventana le suma al contenido (su título y, en el navegador, la dirección). */
const MARCO = 72;

interface Pantalla { availWidth: number; availHeight: number; availLeft?: number; availTop?: number }

export function medidasTele(p: Pantalla): { ancho: number; alto: number; x: number; y: number } {
  const ancho = Math.max(480, Math.floor(Math.min(p.availWidth * 0.94, ((p.availHeight * 0.96 - MARCO - FRANJA_TELE) * 16) / 9)));
  const alto = Math.round((ancho * 9) / 16) + FRANJA_TELE;
  return {
    ancho, alto,
    x: Math.round((p.availLeft ?? 0) + Math.max(0, p.availWidth - ancho) / 2),
    y: Math.round((p.availTop ?? 0) + Math.max(0, p.availHeight - alto - MARCO) / 2),
  };
}

/** Siempre la misma ventana: dos teles a la vez quitan fluidez. False si el navegador no la dejó abrir. */
export function abrirVentanaTele(url: string): boolean {
  const { ancho, alto, x, y } = medidasTele(window.screen as Pantalla);
  const v = window.open(url, "geeper-tv", `popup,width=${ancho},height=${alto},left=${x},top=${y}`);
  v?.focus();
  return v !== null;
}
