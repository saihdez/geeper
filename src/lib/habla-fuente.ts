/**
 * Lo que se dice en un video de internet, sacado de los subtítulos que ya trae (escritos o automáticos): sirve
 * para puntuar el video entero en segundos, sin transcribirlo. Whisper sigue afinando los bordes de cada momento.
 */
import { EMOCION } from "./momentos";

type Pistas = Record<string, unknown[]> | undefined;

/** Pista en el idioma en que se habla: escrita por el creador y, si no hay, la automática original. Nunca una traducción. */
export function pistaDeHabla(j: { language?: unknown; subtitles?: unknown; automatic_captions?: unknown }): { idioma: string; automatica: boolean } | null {
  const escritos = (j.subtitles ?? {}) as NonNullable<Pistas>;
  const automaticos = (j.automatic_captions ?? {}) as NonNullable<Pistas>;
  const original = Object.keys(automaticos).find((k) => k.endsWith("-orig"));
  const habla = typeof j.language === "string" ? j.language : original?.replace(/-orig$/, "");
  if (!habla) return null;
  const base = habla.split("-")[0]!;
  const escrito = Object.keys(escritos).find((k) => k === habla) ?? Object.keys(escritos).find((k) => k.split("-")[0] === base);
  if (escrito) return { idioma: escrito, automatica: false };
  const auto = original ?? (automaticos[habla] ? habla : null);
  return auto ? { idioma: auto, automatica: true } : null;
}

/** Risas, aplausos y gritos anotados en los subtítulos: marcan un buen momento mejor que cualquier palabra. */
const REACCION = /[[(](?:[^\])]*\b)?(?:laugh\w*|applause|cheer\w*|scream\w*|gasp\w*|risas?|aplausos?|gritos?|ovaci[oó]n)\b[^\])]*[\])]/gi;

/** Emoción por segundo de unos subtítulos `json3` de YouTube: cada expresión suma 1 y cada reacción, 3. */
export function emocionPorSegundo(json3: string, n: number): number[] {
  const out = new Array<number>(n).fill(0);
  const eventos = (JSON.parse(json3) as { events?: { tStartMs?: number; segs?: { utf8?: string; tOffsetMs?: number }[] }[] }).events ?? [];
  const palabras = new RegExp(EMOCION.source, "gi");
  for (const e of eventos) {
    const segs = e.segs ?? [];
    const texto = segs.map((s) => s.utf8 ?? "").join("");
    // El segundo de cada hallazgo sale del trozo donde empieza: un renglón puede durar varios segundos.
    const segundoDe = (pos: number) => {
      let largo = 0;
      const s = segs.find((x) => (largo += (x.utf8 ?? "").length) > pos);
      return Math.floor(((e.tStartMs ?? 0) + (s?.tOffsetMs ?? 0)) / 1000);
    };
    for (const [re, peso] of [[palabras, 1], [REACCION, 3]] as const) {
      for (const m of texto.matchAll(re)) {
        const t = segundoDe(m.index);
        if (t >= 0 && t < n) out[t]! += peso;
      }
    }
  }
  return out;
}
