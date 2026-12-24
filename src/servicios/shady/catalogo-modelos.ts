/**
 * Los modelos nuevos de cada fuente para el selector «Modelo» de ShadyAI: Claude (tu suscripción), ChatGPT
 * (tu suscripción, por Codex), NVIDIA (gratis por internet) y Hugging Face (GGUF para bajar a esta PC).
 * La primera vez que se revisa una fuente, todo lo que trae cuenta como ya conocido (sin aviso); desde ahí,
 * lo que aparece después avisa hasta que la persona abre la lista. Hugging Face trae la fecha real de cada
 * modelo; las demás no, así que su fecha es el día en que Geeper lo vio por primera vez.
 * Todo aquí es puro: consultar las fuentes, bajar y guardar lo hace el servicio de ShadyAI.
 */
import { z } from "zod";

export const FUENTES = ["claude", "chatgpt", "nvidia", "huggingface"] as const;
export type Fuente = (typeof FUENTES)[number];

/** Lo que trae una fuente al consultarla. */
export interface Entrada {
  id: string;
  nombre: string;
  /** La fecha real de publicación, si la fuente la da (Hugging Face). */
  fecha?: string;
  /** Hugging Face: el archivo que se bajaría y cuánto pesa. */
  archivo?: string;
  gb?: number;
}

const DeFuente = z.object({
  /** Cuándo vio Geeper cada modelo por primera vez (ISO). */
  vistos: z.record(z.string(), z.string()),
  /** La primera revisión de esta fuente: lo visto ese día no es «nuevo». */
  base: z.string(),
  revisado: z.string().optional(),
});

export const EstadoCatalogo = z.object({
  v: z.literal(2),
  fuentes: z.record(z.string(), DeFuente),
  /** Hasta cuándo ya se avisó (la última vez que se abrió la lista). */
  avisado: z.string(),
  /** Los que la persona sumó al selector, con su prefijo («nvidia:…», «claude:…»). */
  agregados: z.array(z.string()),
});
export type EstadoCatalogo = z.infer<typeof EstadoCatalogo>;

/** El archivo de la versión anterior (sólo NVIDIA) pasa a la de ahora sin perder lo visto ni lo agregado. */
const EstadoV1 = z.object({ v: z.literal(1), vistos: z.record(z.string(), z.string()), base: z.string(), avisado: z.string(), agregados: z.array(z.string()), revisado: z.string().optional() });
export function leerEstadoCatalogo(crudo: unknown): EstadoCatalogo | null {
  const v2 = EstadoCatalogo.safeParse(crudo);
  if (v2.success) return v2.data;
  const v1 = EstadoV1.safeParse(crudo);
  if (!v1.success) return null;
  return {
    v: 2,
    fuentes: { nvidia: { vistos: v1.data.vistos, base: v1.data.base, revisado: v1.data.revisado } },
    avisado: v1.data.avisado,
    agregados: v1.data.agregados.map((id) => `nvidia:${id}`),
  };
}

export const estadoVacio = (ahora: string): EstadoCatalogo => ({ v: 2, fuentes: {}, avisado: ahora, agregados: [] });

/** Suma lo que trajo una fuente (función pura). La primera vez, todo cuenta como conocido. */
export function actualizarFuente(e: EstadoCatalogo, fuente: Fuente, entradas: readonly Entrada[], ahora: string): EstadoCatalogo {
  const previa = e.fuentes[fuente];
  const vistos = { ...(previa?.vistos ?? {}) };
  for (const x of entradas) vistos[x.id] ??= ahora;
  return { ...e, fuentes: { ...e.fuentes, [fuente]: { vistos, base: previa?.base ?? ahora, revisado: ahora } } };
}

/** ¿Hace falta volver a consultar esta fuente? Una vez cada 6 horas (función pura). */
export function tocaRevisar(e: EstadoCatalogo | null, fuente: Fuente, ahora: Date): boolean {
  const r = e?.fuentes[fuente]?.revisado;
  return !r || ahora.getTime() - Date.parse(r) > 6 * 3600_000;
}

/** ¿Es nuevo y la persona todavía no lo vio? (función pura) */
export function esNuevo(e: EstadoCatalogo, fuente: Fuente, id: string): boolean {
  const f = e.fuentes[fuente];
  const visto = f?.vistos[id];
  return !!visto && visto > f.base && visto > e.avisado;
}

/** Las entradas de una fuente, de la más nueva a la más vieja: por su fecha real o por cuándo se vio (pura). */
export function ordenarPorFecha<T extends { desde: string; nombre: string }>(lista: readonly T[]): T[] {
  return [...lista].sort((a, b) => b.desde.localeCompare(a.desde) || a.nombre.localeCompare(b.nombre));
}

export const cambiarAgregado = (e: EstadoCatalogo, id: string, agregar: boolean): EstadoCatalogo => {
  const resto = e.agregados.filter((x) => x !== id);
  return { ...e, agregados: agregar ? [...resto, id] : resto };
};

// ---- Cada fuente ----

const PALABRAS: Record<string, string> = { glm: "GLM", gpt: "GPT", oss: "OSS", deepseek: "DeepSeek", minimax: "MiniMax", vl: "VL", it: "IT", gguf: "", ud: "" };

/** «moonshotai/kimi-k3.1-pro» → «Kimi K3.1 Pro»; «unsloth/Qwen4-35B-A3B-GGUF» → «Qwen4 35B A3B» (pura). */
export function nombreModelo(id: string): string {
  return id
    .slice(id.indexOf("/") + 1)
    .split(/[-_]/)
    .map((p) => PALABRAS[p.toLowerCase()] ?? (/^[a-z]?\d/i.test(p) ? p.toUpperCase() : p.charAt(0).toUpperCase() + p.slice(1)))
    .filter(Boolean)
    .join(" ");
}

/** NVIDIA: lo que no conversa (buscadores, filtros, detectores…) o ya está fijo en la lista. */
const NVIDIA_NO = /embed|rerank|retriev|safety|guard|reward|parse|ocr|translate|clip|starcoder|decision|decider|-vl-|vila|neva|paligemma|deplot|kosmos|fuyu|detector|gliner|pii|calibration/i;
const NVIDIA_FIJOS = new Set(["nvidia/nemotron-3-ultra-550b-a55b", "nvidia/nemotron-3.5-lightning-30b-a3b"]);
export const nvidiaConversa = (id: string) => id.includes("/") && !NVIDIA_NO.test(id) && !NVIDIA_FIJOS.has(id);

/** Claude: los ids de la página de modelos de Anthropic (pura). Sin los de fecha, que repiten al de alias. */
export function idsClaude(pagina: string): string[] {
  return [...new Set(pagina.match(/\bclaude-[a-z]+(?:-\d+)+/g) ?? [])].filter((id) => !/-\d{8}$/.test(id) && /^claude-[a-z]+-\d+(?:-\d+)?$/.test(id));
}

/** «claude-opus-5-5» → «Claude Opus 5.5» (pura). */
export const nombreClaude = (id: string) => id.replace(/^claude-([a-z]+)-(\d+)(?:-(\d+))?$/, (_, f: string, a: string, b?: string) => `Claude ${f.charAt(0).toUpperCase()}${f.slice(1)} ${a}${b ? `.${b}` : ""}`);

/** El más nuevo de cada familia: { opus → claude-opus-5-6 } (pura). */
export function masNuevosClaude(ids: readonly string[]): Map<string, string> {
  const version = (id: string) => id.split("-").slice(2).map(Number);
  const mayor = new Map<string, string>();
  for (const id of ids) {
    const fam = id.split("-")[1] ?? "";
    const otro = mayor.get(fam);
    const [a = 0, b = 0] = version(id);
    const [c = 0, d = 0] = otro ? version(otro) : [-1, -1];
    if (!otro || a > c || (a === c && b > d)) mayor.set(fam, id);
  }
  return mayor;
}

/**
 * Qué modelos de Claude ya están en la lista: el más nuevo de cada familia (Fable, Opus, Sonnet, Haiku) lo
 * cubre el alias de siempre (claude-version.ts lo apunta a esa versión), y los fijos por nombre también (pura).
 */
export function claudeYaEnLista(ids: readonly string[], fijos: readonly string[]): Set<string> {
  return new Set([...masNuevosClaude(ids).values(), ...ids.filter((id) => fijos.includes(id))]);
}

/** Hugging Face: un modelo de la lista de la API (lo que se usa de él). */
export interface ModeloHf { id: string; createdAt?: string; pipeline_tag?: string; downloads?: number; tags?: string[] }
const HF_SIRVE = new Set(["text-generation", "image-text-to-text", "any-to-any"]);

/** Los que valen la pena: conversan, tienen uso real y son de los últimos meses (pura). */
export function filtrarHf(modelos: readonly ModeloHf[], ahora: Date, dias = 120): ModeloHf[] {
  const desde = ahora.getTime() - dias * 86_400_000;
  return modelos.filter((m) => HF_SIRVE.has(m.pipeline_tag ?? "") && (m.downloads ?? 0) >= 5000 && Date.parse(m.createdAt ?? "") >= desde);
}

/** De mejor a peor calidad por bit: el primero que entra en el límite es el que se baja. */
const CUANTOS = [/UD-Q4_K_XL/i, /Q4_K_M/i, /UD-Q3_K_XL/i, /IQ4_XS/i, /Q3_K_M/i, /UD-IQ3_XXS/i, /IQ3_XXS/i, /UD-Q2_K_XL/i];

/** Una versión de un GGUF: sus partes (una o varias) y cómo se llamará en esta PC, ya unida. */
export interface VarianteHf { partes: string[]; final: string; gb: number }

/**
 * La versión que se bajaría: la de mejor calidad que entra en `limiteGb`, con todas sus partes (pura).
 * Deja fuera la de visión (mmproj), los borradores (MTP, dflash) y lo que no es el modelo.
 */
export function elegirArchivoHf(archivos: readonly { path: string; size: number }[], limiteGb: number): VarianteHf | null {
  const grupos = new Map<string, { partes: string[]; bytes: number }>();
  for (const f of archivos) {
    const nombre = f.path.slice(f.path.lastIndexOf("/") + 1);
    if (!nombre.endsWith(".gguf") || /mmproj|^mtp-|^dflash|imatrix|engram/i.test(nombre) || /^(MTP|engram)\//i.test(f.path)) continue;
    const final = nombre.replace(/-\d{5}-of-\d{5}(?=\.gguf$)/, "");
    const g = grupos.get(final) ?? { partes: [], bytes: 0 };
    g.partes.push(f.path);
    g.bytes += f.size;
    grupos.set(final, g);
  }
  for (const c of CUANTOS) {
    for (const [final, g] of grupos) {
      if (c.test(final) && g.bytes / 1e9 <= limiteGb) return { partes: [...g.partes].sort(), final, gb: Math.round((g.bytes / 1e9) * 10) / 10 };
    }
  }
  return null;
}
