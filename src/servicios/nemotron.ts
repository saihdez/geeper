/**
 * Nemotron (NVIDIA NIM) como IA base de Geeper (docs/DECISIONES.md §38). Gratis con una clave de
 * build.nvidia.com; no usa la tarjeta de esta PC. Si no hay clave, no hay internet o NIM falla, cada
 * llamador sigue con la IA local. Lo que lleva datos de personas reales (invitaciones) no pasa por aquí.
 *
 * - «pensar»: Nemotron Ultra 550B, el más capaz (~1 min). Para lo que no se espera mirando la pantalla.
 * - «rapido»: Nemotron 3.5 Lightning 30B sin razonamiento (segundos). Para el chat, ganchos y títulos.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { anotarUso, tokensDeChat } from "./uso-modelos";
import { escribirPrivado, leerPrivado, noExiste } from "./redes/archivo-privado";
import { dirConfig } from "./redes/config";

export type NivelNube = "pensar" | "rapido";

export const MODELOS_NEMOTRON: Record<NivelNube, { id: string; nombre: string; timeoutMs: number; maxTokens: number; razonar: boolean }> = {
  pensar: { id: "nvidia/nemotron-3-ultra-550b-a55b", nombre: "Nemotron Ultra", timeoutMs: 300_000, maxTokens: 16_384, razonar: true },
  rapido: { id: "nvidia/nemotron-3.5-lightning-30b-a3b", nombre: "Nemotron Lightning", timeoutMs: 90_000, maxTokens: 8192, razonar: false },
};

export const URL_NIM = "https://integrate.api.nvidia.com/v1/chat/completions";

/** Donde Geeper guarda la clave que pega la persona (fuera del repo, permisos 600). */
export const rutaClaveNvidia = () => path.join(dirConfig(), "nvidia.key");
/** La que ya usan las herramientas de desarrollo de esta PC (MCP `nemotron`). */
const rutaClaveDesarrollo = () => path.join(os.homedir(), ".config", "nemotron", "nvidia.key");

export type OrigenClave = "variable" | "geeper" | "desarrollo";

/** La clave y de dónde salió; null si no hay o si la nube está apagada (`GEEPER_NUBE=0`, también en las pruebas). */
export function claveNvidia(): { clave: string; origen: OrigenClave } | null {
  if (process.env.GEEPER_NUBE === "0") return null;
  const env = process.env.GEEPER_NVIDIA_KEY?.trim();
  if (env) return { clave: env, origen: "variable" };
  for (const [ruta, origen] of [[rutaClaveNvidia(), "geeper"], [rutaClaveDesarrollo(), "desarrollo"]] as const) {
    try {
      const clave = leerPrivado(ruta).toString("utf8").trim();
      if (clave) return { clave, origen };
    } catch (e) {
      if (!noExiste(e)) console.warn(`[nemotron] ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return null;
}

/** Una clave de NVIDIA tiene la forma `nvapi-…`; se valida antes de guardarla. */
export const pareceClaveNvidia = (t: string) => /^nvapi-[\w-]{20,200}$/.test(t.trim());

export function guardarClaveNvidia(clave: string): void {
  escribirPrivado(rutaClaveNvidia(), `${clave.trim()}\n`);
}

export function borrarClaveNvidia(): void {
  fs.rmSync(rutaClaveNvidia(), { force: true });
}

export class ErrorNube extends Error {}

/** Lo que pasó, en palabras simples (para «sigo con la IA local»). */
export function motivoHttp(estado: number): string {
  if (estado === 401 || estado === 403) return "la clave de NVIDIA no sirve";
  if (estado === 429) return "se acabó la cuota de NVIDIA por ahora";
  if (estado === 404) return "NVIDIA no tiene ese modelo";
  if (estado >= 500) return "NVIDIA tiene un problema";
  return `NVIDIA respondió ${estado}`;
}

export interface OpcionesNube {
  sistema?: string;
  temperatura?: number;
  /** Pedir JSON (`response_format: json_object`). */
  json?: boolean;
  signal?: AbortSignal;
  /** Para pruebas. */
  pedir?: typeof fetch;
  /** Otro modelo del catálogo gratis de NVIDIA (`org/modelo`) en lugar del del nivel. */
  modelo?: string;
}

/** Pregunta a Nemotron y devuelve el texto de la respuesta (sin el razonamiento). Lanza ErrorNube. */
export async function preguntarNemotron(prompt: string, nivel: NivelNube, op: OpcionesNube = {}): Promise<string> {
  const k = claveNvidia();
  if (!k) throw new ErrorNube("no hay clave de NVIDIA");
  // Un modelo agregado del catálogo: sin pedir que no razone (no todos lo admiten) y con margen para responder.
  const m = op.modelo ? { id: op.modelo, maxTokens: 8192, timeoutMs: 240_000, razonar: true } : MODELOS_NEMOTRON[nivel];
  const cuerpo: Record<string, unknown> = {
    model: m.id,
    max_tokens: m.maxTokens,
    messages: [...(op.sistema ? [{ role: "system", content: op.sistema }] : []), { role: "user", content: prompt }],
    ...(op.temperatura === undefined ? {} : { temperature: op.temperatura }),
    ...(op.json ? { response_format: { type: "json_object" } } : {}),
    ...(m.razonar ? {} : { chat_template_kwargs: { enable_thinking: false } }),
  };
  const limite = AbortSignal.timeout(m.timeoutMs);
  let r: Response;
  try {
    r = await (op.pedir ?? fetch)(URL_NIM, {
      method: "POST",
      headers: { Authorization: `Bearer ${k.clave}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(cuerpo),
      signal: op.signal ? AbortSignal.any([op.signal, limite]) : limite,
    });
  } catch (e) {
    if (op.signal?.aborted) throw e;
    anotarUso("nvidia", m.id, { fallo: true });
    throw new ErrorNube(limite.aborted ? "NVIDIA tardó demasiado" : "no hay conexión con NVIDIA");
  }
  if (!r.ok) {
    anotarUso("nvidia", m.id, { fallo: true });
    // Ultra se cae a ratos (404 o 5xx) aunque siga en el catálogo: el rápido responde sin usar la tarjeta.
    if (nivel === "pensar" && !op.modelo && (r.status === 404 || r.status >= 500)) return preguntarNemotron(prompt, "rapido", op);
    throw new ErrorNube(motivoHttp(r.status));
  }
  const datos = (await r.json().catch(() => null)) as { choices?: { message?: { content?: string | null }; finish_reason?: string }[] } | null;
  const eleccion = datos?.choices?.[0];
  const texto = eleccion?.message?.content?.trim();
  anotarUso("nvidia", m.id, { tokens: tokensDeChat(datos), fallo: !texto });
  if (!texto) throw new ErrorNube(eleccion?.finish_reason === "length" ? "la respuesta de NVIDIA se cortó" : "NVIDIA respondió vacío");
  return texto;
}

/**
 * Para los que sólo quieren el texto: Nemotron si se puede, o null (y una línea en el registro) para que
 * el llamador siga con la IA local. Nunca lanza, salvo que se cancele.
 */
export async function nemotronOpcional(prompt: string, nivel: NivelNube, log: (l: string) => void = () => {}, op: OpcionesNube = {}): Promise<string | null> {
  if (!claveNvidia()) return null;
  try {
    return await preguntarNemotron(prompt, nivel, op);
  } catch (e) {
    if (op.signal?.aborted) throw e;
    log(`Nemotron no respondió (${e instanceof Error ? e.message : String(e)}); sigo con la IA local.`);
    return null;
  }
}
