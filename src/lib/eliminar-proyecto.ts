/** Archivo reversible. Las relaciones de la campaña, los trabajos y sus resultados conservan sus ids. */
import { DatosCampana } from "./anuncios/esquema";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { db } from "./db";
import { dirDatos, dirProyecto } from "./rutas";

export const dirPapelera = () => path.join(dirDatos(), "papelera");

/** Nombre en la papelera: el slug y la fecha (sin «:» para que sirva en Windows). */
export function nombreEnPapelera(slug: string, fecha = new Date()): string {
  return `${slug}-${fecha.toISOString().slice(0, 19).replace(/[:T]/g, "-")}`;
}

const prefijo = "papelera.proyecto.";
export const enPapelera = () => db.proyecto.findMany({
  where: { estado: "papelera" }, select: { id: true, nombre: true }, orderBy: { actualizado: "desc" },
});

export async function eliminarProyecto(id: string) {
  return mover(id, false);
}

export async function restaurarProyecto(id: string) {
  return mover(id, true);
}

/** Bloquear la fila antes de verificar tareas. Si la transacción falla se deshace el traslado. */
async function mover(id: string, restaurar: boolean) {
  let deshacer: (() => Promise<void>) | undefined;
  try {
    return await db.$transaction(async (tx) => {
      await tx.$executeRaw`UPDATE "Proyecto" SET "id" = "id" WHERE "id" = ${id}`;
      const p = await tx.proyecto.findUnique({ where: { id } });
      if (!p || restaurar !== (p.estado === "papelera")) throw new Error("Ese proyecto ya no existe en esta lista.");
      const clave = prefijo + id;
      const carpeta = dirProyecto(p.slug);
      let papelera: string | null = null;
      if (restaurar) {
        const registro = await tx.sistema.findUniqueOrThrow({ where: { clave } });
        const previo = JSON.parse(registro.valor) as { nombre: string | null; estado: string };
        papelera = previo.nombre ? path.join(dirPapelera(), path.basename(previo.nombre)) : null;
        await tx.proyecto.update({ where: { id }, data: { estado: previo.estado } });
        await tx.sistema.delete({ where: { clave } });
      } else {
        const activos = await tx.trabajo.count({ where: { proyectoId: id, estado: { in: ["pendiente", "corriendo", "pausado"] } } });
        if (activos) throw new Error(`«${p.nombre}» tiene ${activos === 1 ? "un trabajo" : `${activos} trabajos`} en curso o en pausa. Termina o cancela el trabajo primero.`);
        if (await tx.publicacion.count({ where: { proyectoId: id, estado: { in: ["pendiente", "subiendo", "procesando", "borrador"] } } })) {
          throw new Error("Termina o cancela las publicaciones pendientes de este video primero.");
        }
        for (const fila of await tx.campana.findMany({ select: { datos: true } })) {
          const d = DatosCampana.safeParse(fila.datos);
          if (!d.success) continue;
          const ideas = new Set(d.data.conceptos.filter(c => c.proyectoId === id).map(c => c.id));
          if (d.data.calendario.some(e => ideas.has(e.conceptoId) && e.aprobada && !e.publicacionId)) {
            throw new Error("Retira las aprobaciones pendientes de este video antes de moverlo a la papelera.");
          }
        }
        const nombre = existsSync(carpeta) ? nombreEnPapelera(p.slug) : null;
        papelera = nombre ? path.join(dirPapelera(), nombre) : null;
        // Con nota de una papelera anterior, el video es el de esa carpeta y ésta sólo tiene restos: la nota no se pisa.
        const nota = await tx.sistema.findUnique({ where: { clave } });
        const anterior = nota && (JSON.parse(nota.valor) as { nombre: string | null }).nombre;
        if (!anterior || !existsSync(path.join(dirPapelera(), path.basename(anterior)))) {
          const valor = JSON.stringify({ nombre, estado: p.estado });
          await tx.sistema.upsert({ where: { clave }, create: { clave, valor }, update: { valor } });
        }
        await tx.proyecto.update({ where: { id }, data: { estado: "papelera" } });
      }
      if (papelera) {
        await fs.mkdir(dirPapelera(), { recursive: true });
        const [desde, hasta] = restaurar ? [papelera, carpeta] as const : [carpeta, papelera] as const;
        if (existsSync(hasta)) throw new Error("Ya existe una carpeta con ese nombre. No se sobrescribió nada.");
        await fs.rename(desde, hasta);
        deshacer = () => fs.rename(hasta, desde);
      }
      return { nombre: p.nombre, papelera };
    }, { maxWait: 30_000, timeout: 30_000 });
  } catch (error) {
    await deshacer?.();
    throw error;
  }
}

/** El limpiador general no debe purgar la carpeta de un proyecto recuperable. */
export async function carpetasReservadas() {
  const filas = await db.sistema.findMany({ where: { clave: { startsWith: prefijo } }, select: { valor: true } });
  return new Set(filas.map(f => (JSON.parse(f.valor) as { nombre: string | null }).nombre));
}
