import { esSinUso } from "../sin-uso";
import { ladoDe } from "./texto";

/** Solo el último aviso de una tarea interrumpida. Una detención manual nunca pide otro modelo. */
export function relevoPorCuota(
  tarea: { estado: string; modelo?: string; bloqueo?: unknown } | null,
  ultimo?: { tipo: string; texto: string },
) {
  if (tarea?.estado !== "error" || tarea.bloqueo || !tarea.modelo || !ultimo) return null;
  if (ultimo.tipo !== "aviso" && ultimo.tipo !== "error") return null;
  if (!/^(?:Se agotó la cuota|Tus cuentas de (?:Claude|ChatGPT) se quedaron sin uso)\b/i.test(ultimo.texto)) return null;
  switch (ladoDe(tarea.modelo)) {
    case "claude": return { con: "astra", modelo: "chatgpt:gpt-6.3-astra", nombre: "GPT 6.3 Astra" } as const;
    case "chatgpt": return { con: "opus", modelo: "opus", nombre: "Claude Opus 5.6" } as const;
    default: return null;
  }
}

/** Solo se reenvía una charla en la nube con un modelo disponible. */
export function alternativaCharla(motor: string, error: string, disponibles: string[], ocultos: string[]) {
  if (!esSinUso(error)) return null;
  const opciones = [
    { id: "chatgpt:gpt-6.3-astra", nombre: "GPT 6.3 Astra" },
    { id: "claude:opus", nombre: "Claude Opus 5.6" },
  ];
  const origen = motor.split(":")[0] ?? "";
  if (!["chatgpt", "claude", "auto"].includes(origen)) return null;
  return opciones.find(m => !m.id.startsWith(origen + ":") && disponibles.includes(m.id) && !ocultos.includes(m.id)) ?? null;
}
