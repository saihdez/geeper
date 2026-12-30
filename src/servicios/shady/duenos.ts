/**
 * Cómo se muestran los modelos en el menú de ShadyAI: juntos por dueño (Claude, ChatGPT, Nemotron, Qwen,
 * Gemma), el más capaz arriba, cada uno con su versión y una línea que dice para qué sirve y dónde corre.
 * Los «sin censura» y las versiones anteriores van al final de su dueño.
 */

export const DUENOS = ["claude", "chatgpt", "deepseek", "nemotron", "qwen", "gemma", "otros"] as const;
export type Dueno = (typeof DUENOS)[number];
type Idioma = "es" | "en";

export interface Opcion { id: string; nombre: string; detalle?: string; apagado?: boolean }

/**
 * Los modelos de Claude Code, del más capaz al menos, como los muestra su menú `/model`. Los alias (fable,
 * opus…) apuntan a la versión más nueva que vio ShadyAI y el servicio la manda en el nombre; `version` es la que se
 * muestra si todavía no la mandó.
 */
export const CATALOGO_CLAUDE = [
  { alias: "fable", version: "Fable 5.2", es: "Para los retos más difíciles", en: "For your toughest challenges" },
  { alias: "opus", version: "Opus 5.6", es: "Para trabajo complejo y el día a día", en: "For complex work and everyday tasks" },
  { alias: "sonnet", version: "Sonnet 5.6", es: "El más eficiente, para tareas simples", en: "Most efficient for simpler tasks" },
  { alias: "haiku", version: "Haiku 5.5", es: "El más rápido, para respuestas al momento", en: "Fastest for quick answers" },
  { alias: "claude-fable-5-1", version: "Fable 5.1", es: "Versión anterior de Fable", en: "Previous Fable version" },
  { alias: "claude-haiku-4-5", version: "Haiku 4.5", es: "Versión anterior de Haiku", en: "Previous Haiku version" },
] as const;
/** El que Claude Code usa si no eliges ninguno. */
export const CLAUDE_POR_DEFECTO = "opus";

/** Las familias de ChatGPT, de la más capaz a la menos, con lo que dice su catálogo de cada una. */
const FAMILIAS_GPT = [
  { re: /astra/, es: "El más capaz, para trabajo complejo", en: "Most capable, for complex work" },
  { re: /sol\b/, es: "Rápido, para código y el día a día", en: "Fast, for coding and everyday work" },
  { re: /terra|reserve/, es: "Eficiente; bueno con imágenes", en: "Efficient; good with images" },
  { re: /luna/, es: "Rápido y barato, para tareas fáciles", en: "Fast and affordable, for easy tasks" },
];

const T = {
  es: {
    suscripcion: "Tu suscripción", internet: "Gratis, por internet", pc: "En esta PC, nada sale", anterior: "versión anterior",
    recomendado: "recomendado", codexDefecto: "El que Codex usa por defecto", codeDefecto: "El que Claude Code usa por defecto",
  },
  en: {
    suscripcion: "Your subscription", internet: "Free, over the internet", pc: "On this PC, nothing leaves", anterior: "previous version",
    recomendado: "recommended", codexDefecto: "The one Codex uses by default", codeDefecto: "The one Claude Code uses by default",
  },
};

const texto = (o: Opcion) => `${o.id} ${o.nombre}`.toLowerCase();
const sinCensura = (t: string) => t.includes("sin censura") || /abliterated|uncensored|heretic/.test(t);

export function duenoDe(o: Opcion): Dueno {
  const t = texto(o);
  if (/^(auto|fable|opus|sonnet|haiku|claude-.*)$/.test(o.id) || t.includes("claude")) return "claude";
  if (t.includes("chatgpt") || t.includes("gpt-oss") || t.includes("openai")) return "chatgpt";
  if (t.includes("deepseek")) return "deepseek";
  if (t.includes("nemotron")) return "nemotron";
  if (/qwen|huihui|magnitude/.test(t)) return "qwen";
  if (t.includes("gemma")) return "gemma";
  return "otros";
}

/** «Claude Opus 5.6 (internet…)» → «Opus 5.6»; null si el nombre no trae versión. */
const versionEnNombre = (nombre: string) => /\b(?:Fable|Opus|Sonnet|Haiku) \d+(?:\.\d+)?/.exec(nombre)?.[0] ?? null;
const aliasClaude = (id: string) => id.replace(/^claude:/, "");
/** «chatgpt:gpt-6.2-sol» → 6.2; null si no es un modelo de ChatGPT con versión. */
const versionGpt = (id: string) => { const v = /gpt-(\d+(?:\.\d+)?)-/.exec(id); return v ? Number(v[1]) : null; };
const familiaGpt = (id: string) => FAMILIAS_GPT.findIndex((f) => f.re.test(id));
/** La versión más nueva de cada familia de ChatGPT en la lista: las demás son «anteriores». */
function nuevasGpt(lista: readonly Opcion[]) {
  const max = new Map<number, number>();
  for (const o of lista) { const v = versionGpt(o.id), f = familiaGpt(o.id); if (v !== null && f >= 0) max.set(f, Math.max(max.get(f) ?? 0, v)); }
  return max;
}

/** De más capaz a menos, por dueño; lo que no aparece va después, en el orden en que llegó. */
const ESCALA: Record<Exclude<Dueno, "claude" | "chatgpt">, RegExp[]> = {
  deepseek: [/magnitude/],
  nemotron: [/ultra/, /super/, /lightning|bolt|nano/],
  // Magnitude corre el de 180B desde el disco; Qwen4 35B es el más nuevo y capaz de los que caben en la tarjeta.
  qwen: [/magnitude/, /qwen4/, /q4_k_xl|más fino/, /qwen3\.8-27b\.gguf/, /iq3|rápido/],
  gemma: [/31b/, /26b/, /e4b/],
  otros: [],
};

function rango(o: Opcion, nuevas: Map<number, number>): number {
  const t = texto(o), d = duenoDe(o);
  const extra = sinCensura(t) ? 100 : 0;
  if (d === "claude") {
    const a = aliasClaude(o.id);
    if (a === "auto") return -1;
    const i = CATALOGO_CLAUDE.findIndex((c) => c.alias === a);
    return extra + (i < 0 ? 50 : i);
  }
  if (d === "chatgpt") {
    if (o.id === "chatgpt:auto") return -1;
    if (t.includes("gpt-oss")) return extra + 60;
    const v = versionGpt(o.id), f = familiaGpt(o.id);
    if (v === null || f < 0) return extra + 70;
    // Primero la versión más nueva de cada familia; después las anteriores, de la más nueva a la más vieja.
    return extra + (v === nuevas.get(f) ? f : 10 + Math.round((10 - v) * 10) + f / 10);
  }
  const i = ESCALA[d].findIndex((re) => re.test(t));
  return extra + (i < 0 ? 50 : i);
}

/** Una lista del más capaz al menos; a igual rango, como llegó. */
export function porCapacidad<T extends Opcion>(lista: readonly T[]): T[] {
  const nuevas = nuevasGpt(lista);
  return lista.map((o, i) => ({ o, i, r: rango(o, nuevas) })).sort((a, b) => a.r - b.r || a.i - b.i).map((x) => x.o);
}

/**
 * Rehace los grupos por dueño. El grupo que tenga «auto» (el automático) queda primero tal cual; los dueños sin
 * modelos no aparecen.
 */
export function porDueno<T extends Opcion>(grupos: readonly [string, T[]][], titulo: (d: Dueno) => string, repo = false): [string, T[]][] {
  // En Coding «auto» es Claude Code. En charla el grupo Automático abarca todos los dueños.
  const fijos = repo ? [] : grupos.filter(([, o]) => o.some((m) => m.id === "auto" || m.id === "auto-sin-censura"));
  const resto = grupos.filter((g) => !fijos.includes(g)).flatMap(([, o]) => o);
  const unicos = resto.filter((m, i) => resto.findIndex((x) => x.id === m.id) === i);
  const porDue = DUENOS.map((d): [string, T[]] => [titulo(d), porCapacidad(unicos.filter((m) => duenoDe(m) === d))]).filter(([, o]) => o.length > 0);
  return [...fijos, ...porDue];
}

/**
 * Modelos que otro supera en todo (más rápido y más capaz): nunca se usarían, así que no se muestran. `si` dice cuál
 * tiene que estar para quitar el otro; si no está, el otro se queda porque es el que hay.
 * Qwen4 35B-A3B usa 3B por palabra: es más rápido que el Qwen3.8 27B (denso) y que Gemma 4 26B-A4B, y más capaz.
 */
const QWEN4 = /^(basalt:qwen4|lms:qwen4-35b-a3b)$/i;
const QWEN4_LIBRE = /qwen4.*abliterated/i;
const REDUNDANTES: { quita: RegExp; si: RegExp }[] = [
  { quita: /^(lms|gguf):qwen3\.8-27b(?!.*abliterated)/i, si: QWEN4 },
  // Mientras no esté Qwen4, del Qwen3.8 27B se deja sólo el IQ3, que cabe entero en la tarjeta.
  { quita: /^(lms:qwen3\.8-27b@q4|gguf:qwen3\.8-27b\.gguf$)/i, si: /^(lms:qwen3\.8-27b@iq3|gguf:qwen3\.8-27b-ud-iq3)/i },
  { quita: /^lms:qwen4-35b-a3b$/i, si: /^basalt:qwen4$/ },
  { quita: /^gguf:qwen4-35b-a3b-ud-/i, si: QWEN4 },
  { quita: /^gguf:gemma4-26b/i, si: QWEN4 },
  { quita: /huihui-qwen3\.8.*abliterated/i, si: QWEN4_LIBRE },
  { quita: /gemma-4-26b.*(uncensored|heretic)/i, si: QWEN4_LIBRE },
  { quita: /gemma-4-31b.*(uncensored|heretic)/i, si: /qwen4.*abliterated|gemma-4-26b.*(uncensored|heretic)/i },
];

/** Una versión anterior de Claude o de ChatGPT cuando está la nueva de la misma familia. */
function anteriorConNueva(id: string, ids: readonly string[]): boolean {
  // «ChatGPT» a secas (el que Codex use por defecto) repite uno de la lista: con otros de ChatGPT, sobra.
  if (id === "chatgpt:auto") return ids.some((x) => x.startsWith("chatgpt:") && x !== id);
  // «Magnitude: el más capaz» repite el primero de sus modelos en el disco, que ya sale con su nombre.
  if (id === "magnitude:auto") return ids.some((x) => x.startsWith("magnitude:") && x !== id);
  const c = /^(claude:)?claude-([a-z]+)-\d/.exec(id);
  if (c) return ids.includes(`claude:${c[2]}`) || ids.includes(c[2]!);
  const v = versionGpt(id), f = familiaGpt(id);
  return id.startsWith("chatgpt:") && v !== null && f >= 0 && ids.some((x) => x.startsWith("chatgpt:") && familiaGpt(x) === f && (versionGpt(x) ?? 0) > v);
}

/** La lista sin los modelos que otro supera en todo (salvo `dejar`, el que está elegido). */
export function sinRedundancias<T extends { id: string }>(lista: readonly T[], dejar?: string): T[] {
  const ids = lista.map((m) => m.id);
  return lista.filter((m) => m.id === dejar || !(anteriorConNueva(m.id, ids)
    || REDUNDANTES.some((r) => r.quita.test(m.id) && ids.some((x) => x !== m.id && r.si.test(x)))));
}

/** «Rápidos: títulos, ideas y textos cortos» → «Para títulos, ideas y textos cortos». */
function usoDe(grupo: string | undefined): string | null {
  if (!grupo) return null;
  const [cabeza, resto] = grupo.split(/:\s*/, 2);
  if (!resto) return null;
  return /censura|uncensored/i.test(cabeza ?? "") ? resto.charAt(0).toUpperCase() + resto.slice(1) : `Para ${resto}`;
}

/**
 * El nombre limpio (con su versión) y la línea de abajo: para qué sirve y dónde corre. `grupo` es el uso que
 * manda ShadyAI («Rápidos: …»); `lista` sirve para saber qué versión de ChatGPT es la más nueva.
 */
export function presentar<T extends Opcion>(o: T, idioma: Idioma, grupo?: string, lista: readonly Opcion[] = [o]): T {
  const t = T[idioma];
  const d = duenoDe(o);
  if (d === "claude") {
    const a = aliasClaude(o.id);
    if (a === "auto") {
      const def = CATALOGO_CLAUDE.find((c) => c.alias === CLAUDE_POR_DEFECTO)!;
      return { ...o, nombre: `Claude Code (${t.recomendado})`, detalle: `${versionEnNombre(o.nombre) ?? def.version} · ${def[idioma].charAt(0).toLowerCase()}${def[idioma].slice(1)}` };
    }
    const c = CATALOGO_CLAUDE.find((x) => x.alias === a);
    if (c) return { ...o, nombre: versionEnNombre(o.nombre) ?? c.version, detalle: `${c[idioma]} · ${t.suscripcion}` };
    return { ...o, detalle: t.suscripcion };
  }
  if (d === "chatgpt" && o.id.startsWith("chatgpt:")) {
    if (o.id === "chatgpt:auto") return { ...o, nombre: `ChatGPT (${t.recomendado})`, detalle: `${t.codexDefecto} · ${t.suscripcion}` };
    const f = familiaGpt(o.id), v = versionGpt(o.id);
    const nombre = o.nombre.replace(/\s*\([^)]*\)\s*$/, "");
    if (f < 0) return { ...o, nombre, detalle: t.suscripcion };
    const anterior = v !== null && v !== nuevasGpt(lista).get(f);
    return { ...o, nombre, detalle: `${FAMILIAS_GPT[f]![idioma]}${anterior ? ` (${t.anterior})` : ""} · ${t.suscripcion}` };
  }
  // Los de Nemotron y los de esta PC: «Nombre: extra (dónde, más extra)».
  let nombre = o.nombre;
  const extras: string[] = [];
  let donde: string | null = null;
  for (let m = /\s*\(([^)]*)\)\s*$/.exec(nombre); m; m = /\s*\(([^)]*)\)\s*$/.exec(nombre)) {
    const propios: string[] = [];
    for (const parte of m[1]!.split(/[;,]\s*/)) {
      if (/en esta pc|this pc/i.test(parte)) donde = t.pc;
      else if (/internet|gratis|free/i.test(parte)) donde ??= t.internet;
      else if (!/lm studio/i.test(parte) && parte.trim()) propios.push(parte.trim());
    }
    extras.unshift(...propios);
    nombre = nombre.slice(0, m.index);
  }
  const dosPuntos = nombre.indexOf(": ");
  if (dosPuntos > 0) { extras.unshift(nombre.slice(dosPuntos + 2)); nombre = nombre.slice(0, dosPuntos); }
  nombre = nombre.replace(/\s*·\s*(rápido)$/i, (_, x: string) => { extras.unshift(x); return ""; });
  const lineas = [extras.join(", "), usoDe(grupo), donde].filter(Boolean);
  const detalle = lineas.join(" · ");
  return { ...o, nombre, ...(detalle ? { detalle: detalle.charAt(0).toUpperCase() + detalle.slice(1) } : {}) };
}
