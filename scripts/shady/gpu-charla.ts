import { nombreDueno, tomarGpu } from "../../src/lib/gpu";
import { ErrorPedido } from "./error-pedido";

export async function reservarParaCharla(tomar = tomarGpu) {
  // El motor anterior puede estar descargándose. El límite sólo acota la espera,
  // nunca suelta el candado durante una respuesta.
  const signal = AbortSignal.timeout(4500);
  let dueno = "";
  const candado = await tomar("ShadyAI: charla", {
    esperar: true, signal, soltarAlCancelar: false, alEsperar: (q) => { dueno = nombreDueno(q); },
  }).catch((e: unknown) => {
    if (!signal.aborted) throw e;
    return null;
  });
  if (!candado) {
    const tarea = /^ShadyAI: cambiar un repo(?: #([a-f0-9]+))?$/.exec(dueno);
    if (tarea) throw new ErrorPedido(`La tarea de código${tarea[1] ? " #" + tarea[1] : ""} reserva la tarjeta. En ShadyAI, abre la tarea y pulsa «Detener» para liberarla, o espera a que termine.`);
    throw new ErrorPedido("La tarjeta de video está ocupada con otro trabajo. Prueba con Nemotron o espera un poco.");
  }
  return candado;
}
