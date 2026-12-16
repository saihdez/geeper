/**
 * El orden de los modelos en el menú de ShadyAI: juntos por dueño (Claude, ChatGPT, Nemotron, Qwen, Gemma) y,
 * dentro de cada uno, del más eficiente al menos (el más chico y rápido primero). Los «sin censura» van al
 * final de su dueño, porque son para cuando otro se niega.
 */

export const DUENOS = ["claude", "chatgpt", "nemotron", "qwen", "gemma", "otros"] as const;
export type Dueno = (typeof DUENOS)[number];

interface Opcion { id: string; nombre: string; apagado?: boolean }

const texto = (o: Opcion) => `${o.id} ${o.nombre}`.toLowerCase();

export function duenoDe(o: Opcion): Dueno {
  const t = texto(o);
  if (/^(fable|opus|sonnet|haiku)$/.test(o.id) || t.includes("claude")) return "claude";
  if (t.includes("chatgpt") || t.includes("gpt-oss") || t.includes("openai")) return "chatgpt";
  if (t.includes("nemotron")) return "nemotron";
  if (/qwen|huihui|magnitude/.test(t)) return "qwen";
  if (t.includes("gemma")) return "gemma";
  return "otros";
}

/** De más eficiente a menos, por dueño; lo que no aparece va después, en el orden en que llegó. */
const ESCALA: Record<Dueno, RegExp[]> = {
  claude: [/(^|:)auto\b/, /haiku/, /sonnet/, /opus/, /fable/],
  // Las familias de ChatGPT según su catálogo: Luna (rápido y barato), Terra (eficiente), Sol, Astra (el más capaz).
  chatgpt: [/chatgpt:auto/, /gpt-oss/, /luna/, /terra|reserve/, /-sol\b|\bsol\b/, /astra/],
  nemotron: [/lightning|bolt|nano/, /super/, /ultra/],
  // Qwen4 35B-A3B activa 3B por palabra: el más rápido. Magnitude (180B desde el disco) es el más lento.
  qwen: [/qwen4/, /iq3|rápido/, /qwen3\.8-27b\.gguf/, /q4_k_xl|más fino/, /magnitude/],
  gemma: [/e4b/, /26b/, /31b/],
  otros: [],
};

export function rangoEficiencia(o: Opcion): number {
  const t = texto(o);
  const i = ESCALA[duenoDe(o)].findIndex((re) => re.test(t));
  return (t.includes("sin censura") || /abliterated|uncensored|heretic/.test(t) ? 100 : 0) + (i < 0 ? 50 : i);
}

/** Una lista del más eficiente al menos; a igual rango, como llegó (lo más nuevo primero en ChatGPT). */
export function porEficiencia<T extends Opcion>(lista: readonly T[]): T[] {
  return lista.map((o, i) => ({ o, i, r: rangoEficiencia(o) })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.o);
}

/**
 * Rehace los grupos por dueño. El grupo que tenga «auto» (el automático) queda primero tal cual; los dueños sin
 * modelos no aparecen.
 */
export function porDueno<T extends Opcion>(grupos: readonly [string, T[]][], titulo: (d: Dueno) => string): [string, T[]][] {
  const fijos = grupos.filter(([, o]) => o.some((m) => m.id === "auto"));
  const resto = grupos.filter((g) => !fijos.includes(g)).flatMap(([, o]) => o);
  const unicos = resto.filter((m, i) => resto.findIndex((x) => x.id === m.id) === i);
  const porDue = DUENOS.map((d): [string, T[]] => [titulo(d), porEficiencia(unicos.filter((m) => duenoDe(m) === d))]).filter(([, o]) => o.length > 0);
  return [...fijos, ...porDue];
}
