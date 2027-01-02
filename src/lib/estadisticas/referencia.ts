/**
 * Contra qué comparar los números de cada red: lo que reacciona la gente y cuánto publica una cuenta típica.
 * The Zernio Social Report (agosto a octubre de 2026), https://zernio.com/social-report, CC BY 4.0: 11,5 millones de
 * publicaciones. Su cuenta es la nuestra (me gusta, comentarios y compartidos sobre vistas) y suma los guardados, que
 * Geeper no lee: lo propio puede verse un poco más bajo. Puro: lo usa la pantalla.
 */
import { SEMANA_MS } from "../diagnostico/tipos";

/** Tanto por uno. Entre `bajo` y `alto` está la mitad de las cuentas. */
export interface Referencia { bajo: number; normal: number; alto: number; porSemana: number }

export const REFERENCIA: Record<string, Referencia> = {
  instagram: { bajo: 0.0059, normal: 0.0227, alto: 0.0438, porSemana: 5 },
  tiktok: { bajo: 0.0341, normal: 0.0736, alto: 0.1285, porSemana: 3.3 },
  facebook: { bajo: 0, normal: 0.0041, alto: 0.0139, porSemana: 4.3 },
  youtube: { bajo: 0, normal: 0.0089, alto: 0.0243, porSemana: 5.3 },
};
export const FUENTE_REFERENCIA = "https://zernio.com/social-report";

/** Con menos videos medidos no se compara. */
export const MIN_VIDEOS = 3;
const SEMANAS = 4;

export interface Comparacion extends Referencia {
  /** Lo que reacciona la gente en el video del medio. */
  tuyo: number;
  nivel: "alto" | "normal" | "bajo";
  /** Videos por semana en las últimas cuatro. */
  tuyoPorSemana: number;
}

export function comparar(red: string, videos: { interaccion: number | null; publicada: string | null }[], ahora: number): Comparacion | null {
  const ref = REFERENCIA[red];
  const xs = videos.flatMap((v) => (v.interaccion === null ? [] : [v.interaccion])).sort((a, b) => a - b);
  if (!ref || xs.length < MIN_VIDEOS) return null;
  const m = xs.length >> 1;
  const tuyo = xs.length % 2 ? xs[m]! : (xs[m - 1]! + xs[m]!) / 2;
  const recientes = videos.filter((v) => v.publicada && ahora - Date.parse(v.publicada) < SEMANAS * SEMANA_MS).length;
  return { ...ref, tuyo, nivel: tuyo > ref.alto ? "alto" : tuyo < ref.bajo ? "bajo" : "normal", tuyoPorSemana: recientes / SEMANAS };
}
