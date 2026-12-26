/** Eliminar cosas de la Biblioteca, de cualquier tipo, y deshacerlo: nada se borra, todo pasa a la papelera de Geeper. */
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { dirAvatar } from "@/lib/avatares";
import { db } from "@/lib/db";
import { carpetasReservadas, dirPapelera, eliminarProyecto, nombreEnPapelera, restaurarProyecto } from "@/lib/eliminar-proyecto";
import { dirFuentes } from "@/lib/fuentes";
import { dirInvitacion } from "@/lib/invitaciones/construir";
import { quitarMedio, restaurarMedio } from "./artcraft-motor/medios";
import { dirCorrida3d } from "./escenas3d";
import { dirJuego } from "./juegos";
import { borrarTablero, leerTablero, reponerTablero, type Tablero } from "./tableros";
import { borrarWeb, dirWeb } from "./webs/disco";
import { ocultarTareaWeb, tareasWeb } from "./webs/tareas";

/** Lo que se guarda como una carpeta: cómo se llama en la papelera y dónde vive. */
const CARPETAS: Record<string, { prefijo: string; dir: (id: string) => string }> = {
  avatares: { prefijo: "avatar", dir: dirAvatar },
  "3d": { prefijo: "escena", dir: dirCorrida3d },
  clips: {
    prefijo: "clip",
    dir: (id) => {
      if (!/^[a-f0-9]{12}$/.test(id)) throw new Error("Eso ya no está en la biblioteca.");
      return path.join(dirFuentes(), id);
    },
  },
  invitaciones: { prefijo: "invitacion", dir: dirInvitacion },
  webs: { prefijo: "web", dir: dirWeb },
  juegos: { prefijo: "juego", dir: dirJuego },
};
const FECHA = /^\d{4}(-\d{2}){5}$/;

function partes(clave: string): [tipo: string, id: string] {
  const i = clave.indexOf(":");
  return [clave.slice(0, i), clave.slice(i + 1)];
}

/** Un trabajo en la fila, en marcha o en pausa todavía necesita sus archivos. */
async function revisarLibre(id: string) {
  const trabajos = await db.trabajo.findMany({ where: { estado: { in: ["pendiente", "corriendo", "pausado"] } }, select: { payload: true } });
  if (trabajos.some((t) => JSON.stringify(t.payload ?? null).includes(id))) throw new Error("Un trabajo en marcha todavía lo usa. Espera a que termine o cancélalo en «Trabajos».");
}

/** Lo último que se eliminó con ese nombre. Nunca toca la carpeta de un proyecto de video. */
async function ultimaEnPapelera(nombre: string): Promise<string> {
  const reservadas = await carpetasReservadas();
  const suyas = (await fs.readdir(dirPapelera()).catch(() => [] as string[]))
    .filter((n) => n.startsWith(`${nombre}-`) && FECHA.test(n.slice(nombre.length + 1)) && !reservadas.has(n)).sort();
  const ultima = suyas.at(-1);
  if (!ultima) throw new Error("Eso ya no se puede recuperar.");
  return path.join(dirPapelera(), ultima);
}

async function eliminarTablero(id: string) {
  const tablero = await leerTablero(id);
  if (!tablero) throw new Error("Ese tablero ya no está.");
  const destino = path.join(dirPapelera(), nombreEnPapelera(`tablero-${id}`));
  await fs.mkdir(destino, { recursive: true });
  await fs.writeFile(path.join(destino, "tablero.json"), JSON.stringify(tablero));
  await borrarTablero(id);
}

/** `clave` es la de la Biblioteca: «tipo:id». */
export async function eliminar(clave: string): Promise<void> {
  const [tipo, id] = partes(clave);
  if (tipo === "videos") return void (await eliminarProyecto(id));
  if (tipo === "tableros") return eliminarTablero(id);
  if (tipo === "medio") {
    if (!(await quitarMedio(id))) throw new Error("Eso ya no está en la biblioteca.");
    return;
  }
  const carpeta = CARPETAS[tipo];
  const origen = carpeta?.dir(id);
  if (!origen || !existsSync(origen)) throw new Error("Eso ya no está en la biblioteca.");
  await revisarLibre(id);
  if (tipo === "webs") {
    await borrarWeb(id);
    for (const t of tareasWeb()) if (t.id === id) ocultarTareaWeb(t.tarea);
    return;
  }
  await fs.mkdir(dirPapelera(), { recursive: true });
  await fs.rename(origen, path.join(dirPapelera(), nombreEnPapelera(`${carpeta!.prefijo}-${id}`)));
}

export async function restaurar(clave: string): Promise<void> {
  const [tipo, id] = partes(clave);
  if (tipo === "videos") return void (await restaurarProyecto(id));
  if (tipo === "medio") {
    if (!(await restaurarMedio(id))) throw new Error("Eso ya no se puede recuperar.");
    return;
  }
  if (tipo === "tableros") {
    const origen = await ultimaEnPapelera(`tablero-${id}`);
    await reponerTablero(JSON.parse(await fs.readFile(path.join(origen, "tablero.json"), "utf8")) as Tablero);
    await fs.rm(origen, { recursive: true });
    return;
  }
  const carpeta = CARPETAS[tipo];
  if (!carpeta) throw new Error("Eso ya no se puede recuperar.");
  const destino = carpeta.dir(id);
  if (existsSync(destino)) throw new Error("Ya hay algo con ese nombre. No se sobrescribió nada.");
  await fs.rename(await ultimaEnPapelera(`${carpeta.prefijo}-${id}`), destino);
}
