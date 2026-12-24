/**
 * Imágenes y video por internet con la API gratis de NVIDIA (build.nvidia.com), con la misma clave que
 * Nemotron (`claveNvidia`). No usan la tarjeta de esta PC: sirven cuando está ocupada o para no cargarla.
 *
 *  - **Cosmos3 Nano** (NVIDIA, OpenMDW-1.1): el modelo de mundo más nuevo de NVIDIA. Texto o imagen a
 *    video hasta 720p, y texto a imagen. `POST /v1/cosmos/nvidia/cosmos3-nano`, respuesta síncrona con
 *    `b64_video` o `b64_image`. No acepta semilla.
 *  - **FLUX 3 Image Klein** (Black Forest Labs): texto a imagen. `POST /v1/genai/black-forest-labs/
 *    flux-3-image-klein`, respuesta con `artifacts[0].base64` (JPEG).
 *
 * Son de prueba gratis de NVIDIA (sin costo, con límite de uso que NVIDIA no publica): si se agota, el
 * error lo dice y se puede volver a un modelo de la PC. El texto y la imagen de la escena salen de la PC.
 */
import { anotarUso, tokensDeChat } from "./uso-modelos";
import fs from "node:fs/promises";
import type { Formato } from "@/lib/esquema";
import { claveNvidia } from "./nemotron";

export const URL_COSMOS = "https://ai.api.nvidia.com/v1/cosmos/nvidia/cosmos3-nano";
export const URL_FLUX3 = "https://ai.api.nvidia.com/v1/genai/black-forest-labs/flux-3-image-klein";

export const LICENCIA_COSMOS = "uso personal: OpenMDW-1.1 (nvidia/Cosmos3-Nano), generado con la prueba gratis de la API de NVIDIA";
export const LICENCIA_FLUX3_NUBE = "uso personal: FLUX Kommunity License (Black Forest Labs); generado por internet con la API de NVIDIA";

const ASPECTO: Record<Formato, string> = { "9:16": "9_16", "16:9": "16_9", "1:1": "1_1" };
/** Ancho y alto de FLUX 3 Klein: múltiplos de 16, entre 512 y 1568, sin pasar de 1.062.400 píxeles. */
export const TAMANO_FLUX3: Record<Formato, { width: number; height: number }> = {
  "9:16": { width: 768, height: 1360 },
  "16:9": { width: 1360, height: 768 },
  "1:1": { width: 1024, height: 1024 },
};
export const FPS_COSMOS = 24;
/** A 720p, Cosmos3 Nano hace de 25 a 197 cuadros (unos 8 s a 24 por segundo). */
export const CUADROS_COSMOS = { min: 25, max: 197 } as const;

export type ModoCosmos = "text2video" | "image2video" | "text2image";

export interface PedidoCosmos {
  modo: ModoCosmos;
  prompt: string;
  negativo?: string;
  formato: Formato;
  segundos?: number;
  /** Ruta de la imagen de inicio (image2video). */
  imagen?: string;
}

/** Cuadros 4k+1 que cubren `segundos`, dentro de lo que admite Cosmos a 720p (función pura). */
export function cuadrosCosmos(segundos: number): number {
  const n = Math.ceil((segundos * FPS_COSMOS - 1) / 4 - 1e-6) * 4 + 1;
  return Math.min(CUADROS_COSMOS.max, Math.max(CUADROS_COSMOS.min, n));
}

/** El cuerpo del pedido a Cosmos3 Nano, sin la imagen (función pura). */
export function cuerpoCosmos(p: Omit<PedidoCosmos, "imagen">): Record<string, unknown> {
  const imagen = p.modo === "text2image";
  return {
    model_mode: p.modo,
    prompt: p.prompt.slice(0, 20_000),
    ...(p.negativo?.trim() ? { negative_prompt: p.negativo.trim().slice(0, 20_000) } : {}),
    resolution: `720_${ASPECTO[p.formato]}`,
    num_frames: imagen ? 1 : cuadrosCosmos(p.segundos ?? 5),
    ...(imagen ? {} : { fps: FPS_COSMOS }),
  };
}

/** El cuerpo del pedido a FLUX 3 Klein (función pura). */
export const cuerpoFlux3 = (prompt: string, formato: Formato) => ({ prompt: prompt.slice(0, 2000), ...TAMANO_FLUX3[formato] });

const MIME: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp" };

async function comoDataUri(ruta: string): Promise<string> {
  const ext = ruta.slice(ruta.lastIndexOf(".")).toLowerCase();
  const mime = MIME[ext];
  if (!mime) throw new Error("La imagen de inicio tiene que ser PNG, JPG o WebP.");
  return `data:${mime};base64,${(await fs.readFile(ruta)).toString("base64")}`;
}

/** El mensaje de error de la API, en palabras simples (función pura). */
export function errorNube(estado: number, cuerpo: string): string {
  let detalle = cuerpo.slice(0, 300);
  try {
    const j = JSON.parse(cuerpo) as { error?: { message?: string }; detail?: unknown };
    detalle = j.error?.message ?? (typeof j.detail === "string" ? j.detail : JSON.stringify(j.detail ?? j)).slice(0, 300);
  } catch {
    // no era JSON: va el texto tal cual
  }
  if (estado === 401 || estado === 403) return "NVIDIA no aceptó la clave. Revísala en Sistema → «La IA de Geeper».";
  if (estado === 402 || estado === 429) return `NVIDIA dice que se agotó el uso gratis por ahora (${estado}). Prueba más tarde o elige un modelo de esta PC.`;
  if (estado === 422) return `NVIDIA rechazó el pedido: ${detalle}`;
  return `NVIDIA respondió ${estado}: ${detalle}`;
}

async function pedir(url: string, cuerpo: unknown, signal?: AbortSignal): Promise<Record<string, unknown>> {
  const k = claveNvidia();
  if (!k) throw new Error("Falta la clave de NVIDIA: ponla en Sistema → «La IA de Geeper» para usar los modelos por internet.");
  // Un video a 720p tarda unos minutos del lado de NVIDIA.
  const tiempo = AbortSignal.timeout(15 * 60_000);
  const r = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${k.clave}`, Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
    signal: signal ? AbortSignal.any([signal, tiempo]) : tiempo,
  });
  const texto = await r.text();
  anotarUso("nvidia", url === URL_COSMOS ? "Cosmos3 Nano" : "FLUX 3 Klein", { fallo: !r.ok });
  if (!r.ok) throw new Error(errorNube(r.status, texto));
  return JSON.parse(texto) as Record<string, unknown>;
}

/** Saca el archivo de la respuesta (función pura): base64 del video o de la imagen. */
export function base64DeRespuesta(r: Record<string, unknown>): { b64: string; tipo: "video" | "imagen" } {
  if (typeof r.b64_video === "string") return { b64: r.b64_video, tipo: "video" };
  if (typeof r.b64_image === "string") return { b64: r.b64_image, tipo: "imagen" };
  const a = Array.isArray(r.artifacts) ? (r.artifacts[0] as { base64?: unknown; finishReason?: unknown } | undefined) : undefined;
  if (a?.finishReason === "CONTENT_FILTERED") throw new Error("NVIDIA no dibujó la imagen: su filtro la marcó. Cambia la descripción.");
  if (typeof a?.base64 === "string") return { b64: a.base64, tipo: "imagen" };
  throw new Error("NVIDIA respondió sin la imagen ni el video.");
}

/** Pide a Cosmos3 Nano y guarda el resultado en `destino` (MP4 para video, JPG para imagen). */
export async function generarCosmos(p: PedidoCosmos, destino: string, signal?: AbortSignal): Promise<string> {
  const cuerpo = { ...cuerpoCosmos(p), ...(p.modo === "image2video" && p.imagen ? { input_reference: await comoDataUri(p.imagen) } : {}) };
  const { b64 } = base64DeRespuesta(await pedir(URL_COSMOS, cuerpo, signal));
  await fs.writeFile(destino, Buffer.from(b64, "base64"));
  return destino;
}

/** Pide una imagen a FLUX 3 Klein y la guarda (JPG) en `destino`. */
export async function generarFlux3Nube(prompt: string, formato: Formato, destino: string, signal?: AbortSignal): Promise<string> {
  const { b64 } = base64DeRespuesta(await pedir(URL_FLUX3, cuerpoFlux3(prompt, formato), signal));
  await fs.writeFile(destino, Buffer.from(b64, "base64"));
  return destino;
}

/** Una imagen con el modelo de internet elegido; devuelve la ruta (JPG). */
export async function dibujarNube(modelo: "cosmos" | "flux3", prompt: string, formato: Formato, destino: string, signal?: AbortSignal): Promise<string> {
  return modelo === "cosmos" ? generarCosmos({ modo: "text2image", prompt, formato }, destino, signal) : generarFlux3Nube(prompt, formato, destino, signal);
}

// ---- Ver la imagen de la escena (Nemotron 3 Nano Omni, por internet) ----

export const MODELO_OMNI = "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning";
const URL_CHAT_NVIDIA = "https://integrate.api.nvidia.com/v1/chat/completions";

/** Lo que se le pide: un inventario de lo que se ve, en inglés (así lo usa el paso que escribe el prompt de video). */
export const PEDIDO_VER = [
  "Describe this image for a video generation prompt, in English, in at most 60 words.",
  "Say only what is visible: the main subject and what it is doing, other people or objects and where they are,",
  "the setting, the light and the overall style (photo, illustration, 3D render).",
  "No camera movement, no guesses about what happens next, no intro like 'The image shows'. One paragraph.",
].join(" ");

/** El cuerpo del pedido a Omni con la imagen en base64 (función pura). */
export function cuerpoVer(base64: string, mime: string): Record<string, unknown> {
  return {
    model: MODELO_OMNI,
    max_tokens: 200,
    temperature: 0.3,
    chat_template_kwargs: { enable_thinking: false },
    messages: [{ role: "user", content: [{ type: "text", text: PEDIDO_VER }, { type: "image_url", image_url: { url: `data:${mime};base64,${base64}` } }] }],
  };
}

/** La descripción que sirve, o null si vino vacía o cortada (función pura). */
export function leerVisto(texto: unknown): string | null {
  if (typeof texto !== "string") return null;
  const t = texto.replace(/<think>[\s\S]*?<\/think>/g, "").replace(/\s+/g, " ").trim().replace(/^(the image shows|this image shows)\s*/i, "");
  const palabras = t.split(" ").filter(Boolean).length;
  return palabras >= 5 && palabras <= 120 ? t : null;
}

/**
 * Qué se ve en una imagen, según Nemotron 3 Nano Omni por internet (no usa la tarjeta; tarda ~1 s).
 * Devuelve null sin clave de NVIDIA, con `GEEPER_VER_IMAGEN=0` o si falla: quien lo usa sigue sin esto.
 */
export async function verImagenNube(ruta: string, signal?: AbortSignal): Promise<string | null> {
  if (process.env.GEEPER_VER_IMAGEN === "0") return null;
  const k = claveNvidia()?.clave;
  const mime = MIME[ruta.slice(ruta.lastIndexOf(".")).toLowerCase()];
  if (!k || !mime) return null;
  try {
    const base64 = (await fs.readFile(ruta)).toString("base64");
    const r = await fetch(URL_CHAT_NVIDIA, {
      method: "POST",
      headers: { Authorization: `Bearer ${k}`, "Content-Type": "application/json" },
      body: JSON.stringify(cuerpoVer(base64, mime)),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(45_000)]) : AbortSignal.timeout(45_000),
    });
    if (!r.ok) {
      anotarUso("nvidia", MODELO_OMNI, { fallo: true });
      return null;
    }
    const j = (await r.json()) as { choices?: { message?: { content?: unknown } }[] };
    anotarUso("nvidia", MODELO_OMNI, { tokens: tokensDeChat(j) });
    return leerVisto(j.choices?.[0]?.message?.content);
  } catch (e) {
    if (signal?.aborted) throw e;
    return null;
  }
}
