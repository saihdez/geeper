import { aplicarEdicion } from "./ediciones";
import type { Proyecto } from "./esquema";
import { escenasEnLinea } from "./linea";

/**
 * Un acercamiento parejo, alternado: una foto quieta varios segundos parece un error. Más lento que esto, los cuadros de un cielo o
 * una pared salen iguales y el control de calidad lo rechaza con razón.
 */
export function conVida(p: Proyecto, escena: string, indice: number): Proyecto {
  const e = escenasEnLinea(p).find((x) => x.escena.id === escena);
  if (!e || e.visual.movimiento) return p;
  const [a, b] = [{ escala: 1, x: 0, y: 0 }, { escala: Math.min(1.25, 1.03 + e.duracion * 0.02), x: 0, y: 0 }];
  return aplicarEdicion(p, { tipo: "efectosVisual", escena, movimiento: { ...(indice % 2 ? { desde: b, hasta: a } : { desde: a, hasta: b }), curva: "lineal" } });
}

/** Lo más que se acerca `conPaseo`: el tamaño de las imágenes propias (imagen-local.ts) sale de aquí. */
export const PASEO_MAXIMO = 1.24;

/**
 * Para las imágenes que dibuja Geeper: además de acercarse, la cámara sube o baja. Con sólo el acercamiento, el centro casi no
 * se mueve y sobre una pared lisa uno de cada cuatro cuadros salía repetido (el control de calidad acepta uno de cada diez).
 */
export function conPaseo(p: Proyecto, escena: string, indice: number): Proyecto {
  const lado = indice % 4 < 2 ? 1 : -1;
  // A escala 1,1 sobra un 10 % de imagen: el desplazamiento cabe sin mostrar el borde.
  const [lejos, cerca] = [{ escala: 1.1, x: 0, y: 0.09 * lado }, { escala: PASEO_MAXIMO, x: 0, y: -0.09 * lado }];
  return aplicarEdicion(p, { tipo: "efectosVisual", escena, movimiento: { ...(indice % 2 ? { desde: cerca, hasta: lejos } : { desde: lejos, hasta: cerca }), curva: "lineal" } });
}
