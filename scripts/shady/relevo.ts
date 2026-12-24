import { cuentaConMargen } from "../../src/servicios/cuentas-elegir";
import { leerLista, otrasCuentas, TERMINAL, type TipoCuenta } from "../../src/servicios/cuentas-lista";
import { sesionClaude } from "../../src/servicios/claude-texto";
import { sesionChatgpt } from "../../src/servicios/chatgpt-texto";
import { modelosChatgpt, modelosClaude } from "../../src/servicios/modelos-ia";

export async function relevo(motor: string, evitar: readonly string[] = []) {
  const origen = motor.startsWith("claude:") ? "claude" : motor.startsWith("chatgpt:") ? "chatgpt" : null;
  if (!origen || !leerLista()[origen].saltar) return null;
  const destino = origen === "claude"
    ? { tipo: "chatgpt", motor: "chatgpt:gpt-6.3-astra", modelo: "chatgpt:gpt-6.3-astra", nombre: "GPT 6.3 Astra" } as const
    : { tipo: "claude", motor: "claude:opus", modelo: "opus", nombre: "Claude Opus 5.6" } as const;
  if (evitar.includes(destino.motor)) return null;
  const disponibles = await (destino.tipo === "claude" ? modelosClaude() : modelosChatgpt());
  return disponibles.some(m => m.id === destino.motor) ? destino : null;
}

const sesion = (tipo: TipoCuenta, id: string) => tipo === "claude" ? sesionClaude(id) : sesionChatgpt(id);

// Una vuelta puede pasar al otro proveedor una sola vez. Ambos pueden tener una cuenta «terminal».
export async function otraCuentaConSesion(probadas: Set<string>, tipo: TipoCuenta, actual: string | undefined, sinUso: boolean) {
  const prefijo = tipo + ":";
  probadas.add(prefijo + (actual ?? TERMINAL));
  const propias = [...probadas].filter(id => id.startsWith(prefijo));
  for (const id of otrasCuentas(leerLista()[tipo], propias.map(x => x.slice(prefijo.length)))) {
    probadas.add(prefijo + id);
    if (await sesion(tipo, id)) return { cuenta: id, modelo: undefined, nombre: undefined };
  }
  if (!sinUso || [...probadas].some(id => !id.startsWith(prefijo))) return null;
  const otro = await relevo(prefijo);
  if (!otro) return null;
  const cuenta = await cuentaConMargen(otro.tipo);
  return await sesion(otro.tipo, cuenta) ? { cuenta, ...otro } : null;
}
