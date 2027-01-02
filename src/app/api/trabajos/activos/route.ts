import { soloAMano, TIPOS } from "@/lib/cola";
import { tareasWeb } from "@/servicios/webs/tareas";
import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { PROGRAMADO } from "@/servicios/redes/publicar";

export const dynamic = "force-dynamic";

/** Cuánto sigue a la vista una tarea que terminó, para que se vea que acabó (o que falló). */
const RECIENTE_MS = 20_000;
/** Lo que falló, se cortó o se detuvo sigue más tiempo, para volver a intentarlo desde ahí mismo. */
const POR_REINTENTAR_MS = 10 * 60_000;

const tipoDe = (tipo: string) => (TIPOS as Record<string, { nombre: string; usaGpu: boolean }>)[tipo];

/** Tareas en curso (y las que acaban de terminar) para el panel flotante: liviano, se consulta seguido. */
export async function GET() {
  return manejar(async () => {
    const ahora = Date.now();
    const [trabajos, latido] = await Promise.all([
      db.trabajo.findMany({
        where: { OR: [
          { estado: { in: ["pendiente", "corriendo", "pausado"] } },
          { terminado: { gte: new Date(ahora - RECIENTE_MS) } },
          { estado: { in: ["fallido", "interrumpido", "cancelado"] }, actualizado: { gte: new Date(ahora - POR_REINTENTAR_MS) } },
        ],
        // Lo que espera su hora (puede ser en días) no es una tarea en marcha: se ve en Trabajos y en su video.
        NOT: { estado: "pendiente", etapa: { startsWith: PROGRAMADO } } },
        orderBy: { creado: "asc" },
        select: { id: true, tipo: true, motor: true, estado: true, etapa: true, progreso: true, error: true, creado: true, iniciado: true, terminado: true, proyecto: { select: { id: true, nombre: true } } },
      }),
      db.sistema.findUnique({ where: { clave: "worker.latido" } }),
    ]);
    return json({
      ahora,
      webs: tareasWeb().filter(t => (!t.id && !t.fallo) || ahora - t.actualizado < RECIENTE_MS)
        .map(({ tarea, nombre, id, fallo }) => ({ tarea, nombre, id, error: !!fallo })),
      workerVivo: !!latido && ahora - new Date(latido.valor).getTime() < 60_000,
      trabajos: trabajos.map((t) => ({ ...t, nombre: tipoDe(t.tipo)?.nombre ?? "Trabajo de Geeper", usaGpu: tipoDe(t.tipo)?.usaGpu ?? false, soloAMano: soloAMano(t.tipo) })),
    });
  });
}
