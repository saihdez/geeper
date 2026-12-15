/**
 * Dónde va el botón del asistente cuando la persona lo arrastra, y dónde se abre su panel. Funciones puras:
 * la posición se guarda como fracción de la pantalla (0 a 1 en cada eje), así sigue en el mismo rincón
 * aunque la ventana cambie de tamaño.
 */

export interface Fraccion { fx: number; fy: number }
export interface Punto { x: number; y: number }
export interface Pantalla { ancho: number; alto: number }

/** Dónde se guarda la posición del botón del asistente (localStorage). */
export const CLAVE_POSICION_ASISTENTE = "geeper:asistente:posicion";

/** Margen mínimo con el borde de la pantalla, en px. */
export const MARGEN = 16;

const entre = (v: number, min: number, max: number) => Math.min(Math.max(v, min), Math.max(min, max));

/** Esquina superior izquierda del botón (de lado `tam`) para una fracción guardada. */
export function aPixeles(f: Fraccion, p: Pantalla, tam: number): Punto {
  const libreX = p.ancho - tam - 2 * MARGEN;
  const libreY = p.alto - tam - 2 * MARGEN;
  return { x: MARGEN + entre(f.fx, 0, 1) * Math.max(0, libreX), y: MARGEN + entre(f.fy, 0, 1) * Math.max(0, libreY) };
}

/** La fracción que corresponde a una esquina en px (se limita a la pantalla). */
export function aFraccion(pt: Punto, p: Pantalla, tam: number): Fraccion {
  const libreX = p.ancho - tam - 2 * MARGEN;
  const libreY = p.alto - tam - 2 * MARGEN;
  return {
    fx: libreX > 0 ? entre((pt.x - MARGEN) / libreX, 0, 1) : 0,
    fy: libreY > 0 ? entre((pt.y - MARGEN) / libreY, 0, 1) : 0,
  };
}

/** Lee lo guardado; cualquier cosa rara vale como «sin mover». */
export function leerFraccion(texto: string | null): Fraccion | null {
  if (!texto) return null;
  try {
    const v = JSON.parse(texto) as Partial<Fraccion>;
    if (typeof v.fx !== "number" || typeof v.fy !== "number" || !Number.isFinite(v.fx) || !Number.isFinite(v.fy)) return null;
    return { fx: entre(v.fx, 0, 1), fy: entre(v.fy, 0, 1) };
  } catch { return null; }
}

/**
 * Dónde se abre el panel junto al botón: arriba si el botón está en la mitad de abajo, abajo si está arriba;
 * alineado con el lado del botón más cercano al borde. Siempre entero dentro de la pantalla.
 */
export function lugarPanel(boton: Punto, tam: number, panel: { ancho: number; alto: number }, p: Pantalla, separacion = 12): Punto {
  const derecha = boton.x + tam / 2 > p.ancho / 2;
  const abajo = boton.y + tam / 2 > p.alto / 2;
  const x = derecha ? boton.x + tam - panel.ancho : boton.x;
  const y = abajo ? boton.y - separacion - panel.alto : boton.y + tam + separacion;
  return { x: entre(x, MARGEN, p.ancho - panel.ancho - MARGEN), y: entre(y, MARGEN, p.alto - panel.alto - MARGEN) };
}
