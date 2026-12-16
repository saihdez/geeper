/**
 * Tareas programadas de ShadyAI en el servicio de Linux: arma el motor (src/lib/shady/programadas-motor.ts) con
 * la charla del servicio y atiende las rutas /programadas. Datos en ~/.local/share/shady/programadas.json.
 */
import os from "node:os";
import path from "node:path";
import { PedidoCharla } from "../../src/lib/shady/texto";
import { cambiarCharla, guardarCharla } from "../../src/lib/shady/historial";
import { crearMotor, ErrorProgramada, type MotorProgramadas } from "../../src/lib/shady/programadas-motor";

export const ARCHIVO_PROGRAMADAS = () => process.env.SHADY_PROGRAMADAS ?? path.join(os.homedir(), ".local", "share", "shady", "programadas.json");

let motor: MotorProgramadas | null = null;

/** Lo que se le dice a la IA además del pedido: la fecha de hoy, para que «esta semana» o «hoy» tengan sentido. */
const conFecha = (pedido: string) => `Hoy es ${new Date().toLocaleString("es", { dateStyle: "full", timeStyle: "short" })}.\n\n${pedido}`;

/** Enciende el motor al escuchar el servicio. `charlar` es la misma charla del chat. */
export function iniciarProgramadas(charlar: (d: PedidoCharla) => Promise<{ texto: string; motor: string }>): () => void {
  motor = crearMotor({
    archivo: ARCHIVO_PROGRAMADAS(),
    charlar: (modelo, pedido) => charlar(PedidoCharla.parse({ modo: "charlar", motor: modelo, mensajes: [{ rol: "persona", texto: conFecha(pedido) }] })),
    guardarCharla: ({ titulo, motor: m, pedido, texto }) => {
      const c = guardarCharla({ motor: m, mensajes: [{ rol: "persona", texto: pedido, visible: pedido }, { rol: "ia", texto, motor: m }] });
      cambiarCharla(c.id, { titulo });
      return c.id;
    },
  });
  return motor.arrancar();
}

/** Atiende /programadas…; devuelve null si la ruta no es de aquí. */
export async function atenderProgramadas(metodo: string, partes: string[], leerCuerpo: () => Promise<unknown>): Promise<[number, unknown] | null> {
  if (partes[0] !== "programadas") return null;
  if (!motor) return [503, { error: "Las tareas programadas todavía no arrancan." }];
  try {
    const [, id, accion] = partes;
    if (!id) {
      if (metodo === "GET") return [200, { programadas: motor.listar() }];
      if (metodo === "POST") return [200, motor.crear(await leerCuerpo())];
    } else if (!accion) {
      if (metodo === "GET") return [200, motor.obtener(id)];
      if (metodo === "POST") return [200, motor.editar(id, await leerCuerpo())];
    } else if (metodo === "POST") {
      if (accion === "borrar") { motor.borrar(id); return [200, { ok: true }]; }
      if (accion === "visto") { motor.marcarVisto(id); return [200, { ok: true }]; }
      if (accion === "probar") { void motor.probar(id); return [202, { ok: true }]; }
    }
    return [404, { error: "No existe." }];
  } catch (e) {
    if (e instanceof ErrorProgramada) return [e.message.startsWith("No existe") ? 404 : 409, { error: e.message }];
    throw e;
  }
}
