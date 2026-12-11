/** Lógica pura de `<PantallaGuiada>`: qué dice el botón y por qué está apagado. */

/** «el nombre, el tipo y tu enlace» → lista con comas y «y» antes de la última. */
export function unirFalta(falta: string[]): string {
  if (falta.length <= 1) return falta[0] ?? "";
  return `${falta.slice(0, -1).join(", ")} y ${falta[falta.length - 1]}`;
}

export interface EstadoGuiado {
  /** El botón se puede pulsar. */
  listo: boolean;
  /** «Falta: …» mientras falte algo; null si ya está todo. */
  mensaje: string | null;
  /** Lo que dice el botón: la acción, o lo que falta si hay algo. */
  etiqueta: string;
}

export function estadoGuiado(falta: string[], accion: string, ocupado = false): EstadoGuiado {
  if (ocupado) return { listo: false, mensaje: null, etiqueta: accion };
  if (falta.length) return { listo: false, mensaje: `Falta: ${unirFalta(falta)}`, etiqueta: `Falta ${falta[0]}` };
  return { listo: true, mensaje: null, etiqueta: accion };
}
