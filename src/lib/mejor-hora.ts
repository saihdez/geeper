/**
 * «A buena hora»: a qué hora conviene que salga un video en cada red. Parte de lo que pasa en la mayoría de las cuentas
 * (REJILLA) y, cuando la cuenta ya tiene videos medidos, de lo que le pasa a ella. Puro: lo usan el servidor y las pruebas.
 *
 * REJILLA: The Zernio Social Report (agosto a octubre de 2026), https://zernio.com/social-report, CC BY 4.0. Vistas de cada
 * día (lunes primero) y tramo de 3 horas, en la hora de la cuenta: 100 = lo normal, null = sin datos suficientes.
 * Para actualizarla: github.com/zernio-dev/social-media-benchmarks, `best_time_heatmap.csv`.
 */
const n = null;
const REJILLA = {
  instagram: [[109, 96, 102, 100, 99, 101, 100, 104], [98, 97, 97, 100, 100, 100, 100, 103], [95, 96, 98, 99, 97, 99, 99, 106], [102, 99, 98, 99, 97, 99, 101, 102], [99, 99, 98, 98, 101, 102, 103, 100], [106, 100, 100, 104, 104, 101, 105, 105], [111, 96, 104, 103, 105, 107, 108, 105]],
  tiktok: [[105, n, 97, 103, 101, 102, 100, 102], [102, 110, 97, 97, 101, 100, 100, 101], [100, n, 102, 101, 101, 101, 101, 102], [100, n, 99, 99, 98, 98, 101, 104], [100, n, 97, 100, 98, 98, 101, 101], [105, 101, 101, 102, 102, 101, 100, 103], [105, n, 102, 102, 103, 104, 101, 103]],
  facebook: [[n, n, 102, 101, 101, 105, 105, 109], [n, n, 98, 98, 98, 104, 98, 97], [n, n, 97, 95, 102, 108, 100, 96], [92, n, 101, 99, 100, 106, 100, 103], [n, n, 96, 94, 101, 102, 103, 96], [n, n, 103, 104, 101, 103, 103, 96], [n, n, 108, 107, 106, 111, 110, 107]],
  youtube: [[n, n, 95, 104, 96, 102, 96, 105], [n, n, 94, 98, 98, 94, 99, 96], [n, n, 95, 97, 87, 98, 98, 105], [n, n, 101, 98, 100, 102, 102, 106], [n, n, 108, 102, 101, 97, 99, 104], [n, n, 116, 107, 108, 107, 105, 109], [n, n, 122, 107, 114, 102, 105, 116]],
} satisfies Record<string, (number | null)[][]>;

type RedConHoras = keyof typeof REJILLA;

/** Los tramos en que se propone publicar: de 6 a 24. De madrugada hay pocos datos y nadie revisa cómo salió. */
const TRAMOS = [2, 3, 4, 5, 6, 7];
const HORA_MS = 3_600_000;
/** Con menos videos medidos, lo propio es casualidad. */
export const MIN_PROPIOS = 8;
/** Cuántos puntos cuesta cada día de espera: una hora algo mejor no justifica esperar una semana. */
const COSTO_POR_DIA = 2;
/** Si entre la mejor y la peor hora hay menos que esto, la hora casi no importa. */
const PAREJA = 6;
const MARGEN_MS = 30 * 60_000;

const diaDe = (d: Date) => (d.getDay() + 6) % 7;
const tramoDe = (d: Date) => Math.floor(d.getHours() / 3);

/** Cada casilla con el peso de sus vecinas: un pico suelto en la rejilla suele ser ruido. */
function general(red: RedConHoras, dia: number, tramo: number): number {
  const v = (t: number) => (TRAMOS.includes(t) ? REJILLA[red][dia]![t] : null) ?? 100;
  return v(tramo) / 2 + (v(tramo - 1) + v(tramo + 1)) / 4;
}

export interface VideoConHora { publicada: string | null; vistasPorDia: number | null }

const mediana = (xs: number[]) => {
  const o = [...xs].sort((a, b) => a - b);
  const m = o.length >> 1;
  return o.length % 2 ? o[m]! : (o[m - 1]! + o[m]!) / 2;
};

/** Cuánto suma o resta cada tramo en esta cuenta. null = todavía no hay videos medidos suficientes. */
export function ajustePropio(videos: VideoConHora[]): Map<number, number> | null {
  const utiles = videos.flatMap((v) => (v.publicada && v.vistasPorDia !== null ? [{ tramo: tramoDe(new Date(v.publicada)), vpd: v.vistasPorDia }] : []));
  if (utiles.length < MIN_PROPIOS) return null;
  const normal = mediana(utiles.map((v) => v.vpd));
  if (!(normal > 0)) return null;
  const out = new Map<number, number>();
  for (const t of new Set(utiles.map((v) => v.tramo))) {
    const suyos = utiles.filter((v) => v.tramo === t).map((v) => (v.vpd / normal) * 100);
    // Un solo video muy visto no decide: se acota y pesa según cuántos hay.
    out.set(t, (Math.min(200, Math.max(50, mediana(suyos))) - 100) * (suyos.length / (suyos.length + 5)));
  }
  return out;
}

export interface Sugerencia {
  cuando: Date;
  /** De dónde sale: de sus videos, de la mayoría de las cuentas, o da casi igual en esa red. */
  porque: "tuyos" | "general" | "parejo";
}

/** La mejor hora libre de los próximos 7 días. `ocupadas`: lo que ya sale o salió en esa cuenta; se evita repetir el día. */
export function sugerirHora(p: { red: RedConHoras; ahora: Date; ocupadas?: Date[]; propio?: Map<number, number> | null }): Sugerencia {
  const dias = new Set((p.ocupadas ?? []).map((d) => d.toDateString()));
  const puntos = (dia: number, tramo: number) => general(p.red, dia, tramo) + (p.propio?.get(tramo) ?? 0);
  const huecos = Array.from({ length: 8 }, (_, i) => i).flatMap((i) => TRAMOS.map((tramo) => {
    const cuando = new Date(p.ahora.getFullYear(), p.ahora.getMonth(), p.ahora.getDate() + i, tramo * 3);
    return { cuando, valor: puntos(diaDe(cuando), tramo) - ((cuando.getTime() - p.ahora.getTime()) / (24 * HORA_MS)) * COSTO_POR_DIA };
  })).filter((h) => h.cuando.getTime() >= p.ahora.getTime() + MARGEN_MS);
  const libres = huecos.filter((h) => !dias.has(h.cuando.toDateString()));
  const mejor = (libres.length ? libres : huecos).reduce((a, b) => (b.valor > a.valor ? b : a));
  const todos = REJILLA[p.red].flatMap((_, dia) => TRAMOS.map((t) => puntos(dia, t)));
  const pareja = Math.max(...todos) - Math.min(...todos) < PAREJA;
  return { cuando: mejor.cuando, porque: pareja ? "parejo" : p.propio ? "tuyos" : "general" };
}

/** Para un plan: la mejor hora de ese día (0 = lunes), o `siempre` si no se gana nada claro con cambiarla. */
export function horaDelDia(red: string | undefined, dia: number, siempre: string): string {
  if (!red || !(red in REJILLA)) return siempre;
  const r = red as RedConHoras;
  const mejor = TRAMOS.reduce((a, b) => (general(r, dia, b) > general(r, dia, a) ? b : a));
  const gana = general(r, dia, mejor) - general(r, dia, Math.floor(Number(siempre.slice(0, 2)) / 3));
  return gana >= 3 ? `${String(mejor * 3).padStart(2, "0")}:00` : siempre;
}
