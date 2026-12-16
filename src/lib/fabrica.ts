/**
 * ¿El visual de una escena sigue siendo el que hizo la fábrica (MoneyPrinterTurbo)? Lo es la imagen de MPT
 * y también la que se volvió a dibujar con otro modelo al crear el video (repintar.ts): las dos son
 * «la imagen de la escena» para los pasos que siguen (animar, cámara 3D, «Todo en 3D»). Función pura.
 */
export const esDeLaFabrica = (a?: { source: string; regenerar: Record<string, unknown> }) => !!a && (a.source === "mpt" || a.regenerar.repintada === true);
