/**
 * Cuánto se usa cada modelo desde Geeper: una línea por pedido en `uso-modelos/<mes>.jsonl`. NVIDIA y los modelos de esta PC
 * no informan cuánto llevas, así que se cuenta aquí. Sólo el modelo, los tokens y la hora: nunca lo que se pidió ni la respuesta.
 * Las tareas de ShadyAI no se anotan: ya guardan sus tokens (uso-modelos-resumen.ts).
 */
import fs from "node:fs";
import path from "node:path";
import { dirConfig } from "./redes/config";

export type LugarModelo = "claude" | "chatgpt" | "nvidia" | "pc";
export interface LineaUso { cuando: number; lugar: LugarModelo; modelo: string; tokens?: number; fallo?: true }

export const rutaUso = (d: Date) => path.join(dirConfig(), "uso-modelos", `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}.jsonl`);

/** Anota un pedido. Nunca lanza: contar no puede tumbar una respuesta. */
export function anotarUso(lugar: LugarModelo, modelo: string, datos: { tokens?: number; fallo?: boolean } = {}): void {
  // En las pruebas, sólo con una carpeta propia.
  if (process.env.VITEST && !process.env.GEEPER_CONFIG) return;
  const ahora = new Date();
  const linea: LineaUso = { cuando: ahora.getTime(), lugar, modelo, ...(datos.tokens ? { tokens: datos.tokens } : {}), ...(datos.fallo ? { fallo: true } : {}) };
  try {
    fs.mkdirSync(path.dirname(rutaUso(ahora)), { recursive: true });
    fs.appendFileSync(rutaUso(ahora), `${JSON.stringify(linea)}\n`, { mode: 0o600 });
  } catch { /* disco lleno o sin permiso: se pierde la cuenta, no la respuesta */ }
}

/** Los tokens que informa un servicio compatible con OpenAI. */
export function tokensDeChat(respuesta: unknown): number | undefined {
  const u = (respuesta as { usage?: { prompt_tokens?: unknown; completion_tokens?: unknown } | null } | null)?.usage;
  const n = Number(u?.prompt_tokens ?? 0) + Number(u?.completion_tokens ?? 0);
  return Number.isFinite(n) && n > 0 ? n : undefined;
}
