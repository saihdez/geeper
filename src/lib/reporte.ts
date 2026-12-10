/**
 * «Tu semana en números»: compara la foto de esta semana con la anterior. Sólo cifras que se leyeron o
 * anotaron: una cifra que falta es «sin dato», no cero, y nada se estima. Pura: sin base ni red.
 */
import { z } from "zod";

export const Foto = z.object({
  /** ISO: cuándo se tomó. */
  tomada: z.string(),
  videos: z.array(z.object({ id: z.string(), titulo: z.string(), publicada: z.string().nullable(), vistas: z.number().nullable() })),
});
export type Foto = z.infer<typeof Foto>;

/** Con menos vistas todavía no dice si el mensaje funcionó (como en Resultados). */
const POCOS_DATOS = 100;

export interface Reporte {
  /** ISO de las dos fotos que se comparan. */
  desde: string;
  hasta: string;
  publicados: number;
  /** Cuántos videos se pudieron comparar y las vistas que sumaron; null si ninguno. */
  comparados: number;
  ganadas: number | null;
  creciente: { titulo: string; ganadas: number } | null;
  /** El que conviene repetir (el que más creció, si ya tiene vistas suficientes). */
  repetir: string | null;
}

export function compararFotos(antes: Foto, ahora: Foto): Reporte {
  const previas = new Map(antes.videos.map((v) => [v.id, v.vistas]));
  const comparables = ahora.videos.flatMap((v) => {
    const previa = previas.get(v.id);
    return previa === null || previa === undefined || v.vistas === null ? [] : [{ titulo: v.titulo, vistas: v.vistas, ganadas: v.vistas - previa }];
  });
  const mejor = comparables.reduce<(typeof comparables)[number] | null>((m, v) => (v.ganadas > (m?.ganadas ?? 0) ? v : m), null);
  return {
    desde: antes.tomada,
    hasta: ahora.tomada,
    publicados: ahora.videos.filter((v) => v.publicada !== null && v.publicada > antes.tomada && v.publicada <= ahora.tomada).length,
    comparados: comparables.length,
    ganadas: comparables.length ? comparables.reduce((s, v) => s + v.ganadas, 0) : null,
    creciente: mejor ? { titulo: mejor.titulo, ganadas: mejor.ganadas } : null,
    repetir: mejor && mejor.vistas >= POCOS_DATOS ? mejor.titulo : null,
  };
}

const dia = (iso: string) => new Date(iso).toLocaleDateString("es", { day: "numeric", month: "long" });

/** Las frases del bloque de Resultados; juntas son lo que copia «Copiar resumen». */
export function frasesReporte(r: Reporte): string[] {
  const n = (x: number) => x.toLocaleString("es");
  return [
    `Del ${dia(r.desde)} al ${dia(r.hasta)}.`,
    r.publicados === 1 ? "Publicaste 1 video." : `Publicaste ${r.publicados} videos.`,
    r.ganadas === null ? "Vistas nuevas: sin dato todavía." : `Vistas nuevas: ${n(r.ganadas)}, contando ${r.comparados === 1 ? "1 video que ya tenía cifra" : `${r.comparados} videos que ya tenían cifra`}.`,
    ...(r.creciente ? [`El que más creció: «${r.creciente.titulo}» (+${n(r.creciente.ganadas)}).`] : []),
    ...(r.repetir ? [`Conviene repetir el mensaje de «${r.repetir}».`] : []),
  ];
}
