/**
 * Elegir con qué cuenta empezar un trabajo largo (una tarea de ShadyAI, el chat de un programa): la primera,
 * en el orden que eligió la persona, que tenga la sesión iniciada y le quede uso. Las respuestas cortas no lo
 * necesitan: prueban en orden y saltan si una se queda sin uso (`conCuentas` en cuentas-lista.ts).
 */
import { sesionChatgpt } from "./chatgpt-texto";
import { sesionClaude } from "./claude-texto";
import { entornoDeCuenta, leerLista, ordenDeUso, TERMINAL, type TipoCuenta } from "./cuentas-lista";
import { usoChatgpt, usoClaude, type UsoCuenta } from "./uso-cuentas";

/** ¿Le queda uso? Sin datos de uso, se da por bueno (pura). */
export const tieneMargen = (u: UsoCuenta) => !u.limites.some((l) => l.usado >= 100);

export async function cuentaConMargen(tipo: TipoCuenta): Promise<string> {
  const orden = ordenDeUso(leerLista()[tipo]);
  const sesion = tipo === "claude" ? sesionClaude : sesionChatgpt;
  const uso = tipo === "claude" ? usoClaude : usoChatgpt;
  let conSesion: string | null = null;
  for (const id of orden) {
    if (!(await sesion(id))) continue;
    conSesion ??= id;
    if (orden.length === 1 || tieneMargen(await uso(id))) return id;
  }
  return conSesion ?? orden[0] ?? TERMINAL;
}

/** El entorno para correr el programa con la cuenta que tenga margen. */
export async function entornoConMargen(tipo: TipoCuenta): Promise<{ id: string; env: Record<string, string> }> {
  const id = await cuentaConMargen(tipo);
  return { id, env: entornoDeCuenta(tipo, id) };
}
