/**
 * Los modelos de conversar del catálogo gratis de NVIDIA (build.nvidia.com), para el selector de ShadyAI.
 * NVIDIA no dice cuándo salió cada uno, así que «más recientes» es «el que Geeper vio primero más tarde»:
 * la primera vez se guardan todos como ya conocidos (sin aviso) y desde ahí cada modelo nuevo avisa hasta
 * que la persona abre la lista. Los que agrega aparecen en «Modelo» como `nvidia:<org/modelo>`.
 * La lógica es pura; leer y guardar el archivo lo hace el servicio de ShadyAI.
 */
import { z } from "zod";

export const PREFIJO_NVIDIA = "nvidia:";

/** Lo que no conversa (buscadores, filtros de seguridad, OCR, traductores…) o ya está fijo en la lista. */
const NO_CONVERSA = /embed|rerank|retriev|safety|guard|reward|parse|ocr|translate|clip|nemoretriever|starcoder|decision|-vl-|vila|neva|paligemma|deplot|kosmos|fuyu|detector|gliner|pii|decider|calibration/i;
const YA_FIJOS = new Set(["nvidia/nemotron-3-ultra-550b-a55b", "nvidia/nemotron-3.5-lightning-30b-a3b"]);

export const EstadoCatalogo = z.object({
  v: z.literal(1),
  /** Cuándo vio Geeper cada modelo por primera vez (ISO); los de la primera revisión, con esa fecha. */
  vistos: z.record(z.string(), z.string()),
  /** La primera revisión: lo visto ese día no es «nuevo». */
  base: z.string(),
  /** Hasta cuándo ya se avisó (la última vez que se abrió la lista). */
  avisado: z.string(),
  agregados: z.array(z.string()),
  /** Cuándo se consultó el catálogo por última vez. */
  revisado: z.string().optional(),
});
export type EstadoCatalogo = z.infer<typeof EstadoCatalogo>;

export interface ModeloCatalogo {
  id: string;
  nombre: string;
  /** Desde cuándo lo conoce Geeper (ISO). */
  desde: string;
  nuevo: boolean;
  agregado: boolean;
}

/** Sólo los que sirven para conversar y no están ya en la lista fija (función pura). */
export const sirveParaConversar = (id: string) => !NO_CONVERSA.test(id) && !YA_FIJOS.has(id);

const PALABRAS: Record<string, string> = { glm: "GLM", gpt: "GPT", oss: "OSS", deepseek: "DeepSeek", minimax: "MiniMax", vl: "VL", it: "IT" };

/** «moonshotai/kimi-k3.1-pro» → «Kimi K3.1 Pro» (función pura). */
export function nombreModelo(id: string): string {
  return id
    .slice(id.indexOf("/") + 1)
    .split("-")
    .map((p) => PALABRAS[p.toLowerCase()] ?? (/^[a-z]?\d/i.test(p) ? p.toUpperCase() : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(" ");
}

/** Suma al estado lo que trae el catálogo ahora (función pura). La primera vez, todo cuenta como conocido. */
export function actualizarCatalogo(previo: EstadoCatalogo | null, ids: readonly string[], ahora: string): EstadoCatalogo {
  const utiles = ids.filter(sirveParaConversar);
  if (!previo) return { v: 1, vistos: Object.fromEntries(utiles.map((id) => [id, ahora])), base: ahora, avisado: ahora, agregados: [], revisado: ahora };
  const vistos = { ...previo.vistos };
  for (const id of utiles) vistos[id] ??= ahora;
  return { ...previo, vistos, revisado: ahora };
}

/** La lista para mostrar: los que siguen en el catálogo, de los más recientes a los más viejos (función pura). */
export function listaCatalogo(e: EstadoCatalogo, enCatalogo: readonly string[]): ModeloCatalogo[] {
  const hoy = new Set(enCatalogo);
  return Object.entries(e.vistos)
    .filter(([id]) => (hoy.has(id) && sirveParaConversar(id)) || e.agregados.includes(id))
    .map(([id, desde]) => ({ id, nombre: nombreModelo(id), desde, nuevo: desde > e.base && desde > e.avisado && !e.agregados.includes(id), agregado: e.agregados.includes(id) }))
    .sort((a, b) => b.desde.localeCompare(a.desde) || a.nombre.localeCompare(b.nombre));
}

/** Agregar o quitar uno del selector (función pura). */
export function cambiarAgregado(e: EstadoCatalogo, id: string, agregar: boolean): EstadoCatalogo {
  const resto = e.agregados.filter((x) => x !== id);
  return { ...e, agregados: agregar ? [...resto, id] : resto };
}

/** Las opciones que suma al selector «Modelo» (función pura). */
export function opcionesAgregadas(e: EstadoCatalogo | null): { id: string; nombre: string }[] {
  return (e?.agregados ?? []).map((id) => ({ id: `${PREFIJO_NVIDIA}${id}`, nombre: `${nombreModelo(id)} (internet, gratis)` }));
}

/** ¿Hace falta volver a preguntar a NVIDIA? Una vez cada 6 horas (función pura). */
export const tocaRevisar = (e: EstadoCatalogo | null, ahora: Date) => !e?.revisado || ahora.getTime() - Date.parse(e.revisado) > 6 * 3600_000;
