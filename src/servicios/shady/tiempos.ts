/**
 * Cuánto suele tardar ShadyAI: con lo que tardaron las últimas respuestas o vueltas del mismo modelo se
 * estima la próxima (la mediana, para que una vuelta rara no la mueva).
 */
export const MUESTRAS = 10;

/** La mediana redondeada a segundos; sin datos, undefined. */
export function mediana(xs: readonly number[]): number | undefined {
  const v = xs.filter((x) => Number.isFinite(x) && x > 0).sort((a, b) => a - b);
  if (!v.length) return undefined;
  const m = v.length >> 1;
  return Math.round(v.length % 2 ? v[m]! : (v[m - 1]! + v[m]!) / 2);
}

/** Suma una duración a las de un modelo, dejando sólo las últimas `MUESTRAS`. */
export function sumarTiempo(tiempos: Record<string, number[]>, modelo: string, segundos: number): Record<string, number[]> {
  if (!(segundos > 0)) return tiempos;
  return { ...tiempos, [modelo]: [...(tiempos[modelo] ?? []), Math.round(segundos)].slice(-MUESTRAS) };
}

/** Segundos desde una fecha ISO hasta ahora (0 si no hay fecha o es inválida). */
export function segundosDesde(iso: string | undefined, ahora = Date.now()): number {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? Math.max(0, Math.round((ahora - t) / 1000)) : 0;
}
