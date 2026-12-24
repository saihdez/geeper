import { z } from "zod";

export const MAX_MENSAJE = 20_000;
export const INICIO_RESUMEN = "Resume esta conversación para poder seguirla sin el texto completo.";
export const MAX_IMAGENES = 3;
export const MAX_BYTES = 4_500_000;
export const Contexto = z.object({
  nivel: z.enum(["low", "medium", "high", "xhigh", "max"]).optional(),
  /** Modo rápido: más velocidad a cambio de más consumo del plan (Claude Code y Codex). */
  rapido: z.boolean().optional(),
  /** Ultracode de Claude Code: planifica y reparte el trabajo en un flujo con varios agentes (tareas grandes). */
  ultracode: z.boolean().optional(),
  imagenes: z.array(z.object({
    tipo: z.enum(["image/png", "image/jpeg", "image/webp"]),
    datos: z.string().min(4).max(MAX_BYTES * 4 / 3).regex(/^[A-Za-z0-9+/]+={0,2}$/),
  })).max(MAX_IMAGENES).optional(),
});
export type Contexto = z.infer<typeof Contexto>;

export function opcionesClaude({ nivel, imagenes, rapido, ultracode }: Contexto) {
  // Se piden sólo para esta sesión: no cambian los ajustes de Claude Code de la persona.
  const ajustes = { ...(rapido ? { fastMode: true } : {}), ...(ultracode ? { ultracode: true } : {}) };
  return [
    ...(nivel ? ["--effort", nivel] : []),
    ...(Object.keys(ajustes).length ? ["--settings", JSON.stringify(ajustes)] : []),
    ...(imagenes?.length ? ["--input-format", "stream-json"] : []),
  ];
}

export function entradaClaude(texto: string, { imagenes }: Contexto) {
  if (!imagenes?.length) return texto;
  const content = [
    ...imagenes.map(({ tipo, datos }) => ({ type: "image", source: { type: "base64", media_type: tipo, data: datos } })),
    { type: "text", text: texto },
  ];
  return JSON.stringify({ type: "user", message: { role: "user", content } }) + "\n";
}
