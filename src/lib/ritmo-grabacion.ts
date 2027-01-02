/** Los ritmos de «Tu grabación, editada sola» y cómo se mide el de un video que gusta. Sin disco ni programas. */

export const RITMOS = {
  tranquilo: { umbral: 0.7, dejar: 0.35, escena: 8, cada: 8 },
  agil: { umbral: 0.45, dejar: 0.22, escena: 5, cada: 5 },
  rapido: { umbral: 0.35, dejar: 0.16, escena: 3.5, cada: 3.5 },
} as const;
/**
 * umbral/dejar: las pausas de más de `umbral` s quedan en `dejar` s. escena: cada cuánto cambia el acercamiento.
 * cada: lo mínimo entre dos textos grandes. Todo en segundos.
 */
export type Ritmo = keyof typeof RITMOS;
export const IDS_RITMO = ["tranquilo", "agil", "rapido"] as const satisfies readonly Ritmo[];

/** Lo que se agrega y se puede apagar. Sus nombres: «grabar.editar.partes.<id>» en los mensajes. */
export const PARTES = ["destacados", "acercamientos", "sonidos"] as const;
export type Parte = (typeof PARTES)[number];

export interface Medida {
  segundos: number;
  cortes: number;
  /** Lo que dura una toma (mediana, s). */
  toma: number;
  /** Pausas de 0,6 s o más, por minuto. Con música de fondo no se oye ninguna. */
  pausas: number;
}

/** Los cortes que anota ffmpeg (`select='gt(scene,…)',showinfo`), en segundos. */
export const leerCortes = (stderr: string): number[] => [...stderr.matchAll(/pts_time:\s*([\d.]+)/g)].map((m) => Number(m[1]));

export function medir(cortes: number[], pausas: number, segundos: number): Medida {
  const dentro = cortes.filter((c) => c > 0.05 && c < segundos - 0.05).sort((a, b) => a - b);
  const bordes = [0, ...dentro, segundos];
  const tomas = bordes.slice(1).map((b, i) => b - bordes[i]!).sort((a, b) => a - b);
  return { segundos, cortes: dentro.length, toma: tomas[tomas.length >> 1]!, pausas: (pausas * 60) / segundos };
}

/**
 * El ritmo que más se parece. Mandan las tomas, con los puntos medios entre los ritmos de arriba; si casi no tiene
 * cortes (alguien hablando de corrido), las pausas.
 */
export function ritmoDe(m: Medida): Ritmo {
  if (m.cortes >= 3) return m.toma <= 4.2 ? "rapido" : m.toma <= 6.5 ? "agil" : "tranquilo";
  return m.pausas > 4 ? "tranquilo" : "agil";
}
