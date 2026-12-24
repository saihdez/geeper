import { readFile, writeFile, unlink, stat } from "node:fs/promises";
import { join } from "node:path";
import { esquemaTablero, type Tablero } from "../../src/servicios/shady/entregas";
import { dueno, general, revisar, type Comentario, type Trabajo } from "./aprobacion";
import type { Gh } from "./triaje";

async function tablero(dir: string) {
  return esquemaTablero.parse(JSON.parse(await readFile(join(dir, "tablero.json"), "utf8")));
}

// Sólo el automatizador escribe tablero.json. Un recibo por revisión permite mostrar
// el resultado inmediatamente y evita que otra pestaña duplique la orden.
const recibo = (dir: string, revision: string) => join(dir, "aprobada-" + revision);

export async function vistaTablero(dir: string, local: boolean): Promise<Tablero> {
  const datos = await tablero(dir);
  for (const ticket of datos.tickets) {
    if (!ticket.propuesta) continue;
    const { revision } = ticket.propuesta;
    delete ticket.propuesta.origen;
    if (!local) delete ticket.propuesta;
    const enviado = await stat(recibo(dir, revision)).catch(() => null);
    if (ticket.fase === "pendiente" && enviado) {
      ticket.fase = "cola";
      ticket.actualizado = enviado.mtimeMs;
      delete ticket.propuesta;
    }
  }
  return datos;
}

export async function aprobarDesdeTablero(gh: Gh, dir: string, numero: number, revision: string) {
  const ticket = (await tablero(dir)).tickets.find(t => t.numero === numero);
  const propuesta = ticket?.propuesta;
  if (ticket?.fase !== "pendiente" || !propuesta?.origen || propuesta.revision !== revision) return 409;
  const ruta = recibo(dir, revision);
  const bloqueo = ruta + ".lock";
  const anterior = await stat(bloqueo).catch(() => null);
  if (anterior && Date.now() - anterior.mtimeMs > 300000) await unlink(bloqueo);
  try {
    await writeFile(bloqueo, "", {flag: "wx", mode: 0o600});
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "EEXIST") return 409;
    throw e;
  }
  try {
    if (await stat(ruta).catch(() => null)) return 200;
    const origen = propuesta.origen;
    const trabajo: Trabajo = JSON.parse(await readFile(join(dir, "plan-" + origen + ".json"), "utf8"));
    if (!trabajo.abierto || trabajo.sha || trabajo.numero !== numero || trabajo.plan.cuerpo !== propuesta.plan ||
      trabajo.plan.titulo !== ticket.titulo || !trabajo.aviso || !trabajo.avisoBuzon) return 409;
    if ((await gh.pedir("GET", "/user") as {id: number}).id !== dueno) return 403;
    const estado = await revisar(gh, origen, trabajo);
    if (!estado || (!estado.aprobada && estado.revision !== revision)) return 409;
    if (!estado.aprobada) {
      const comentario = await gh.pedir("POST", general + "/" + numero + "/comments", { body: "/aprobar" }) as Comentario;
      if (comentario.user.id !== dueno || comentario.body !== "/aprobar" || !comentario.id) return 502;
    }
    await writeFile(ruta, "", {mode: 0o600});
    return 200;
  } finally {
    await unlink(bloqueo).catch(() => {});
  }
}
