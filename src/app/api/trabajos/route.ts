import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { ESCRITORIO } from "@/lib/plataforma";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return manejar(() => listar(req));
}

async function listar(req: Request) {
  const u = new URL(req.url);
  const proyectoId = u.searchParams.get("proyecto") ?? undefined;
  const comunes = {
    orderBy: { creado: "desc" },
    // Lo que pinta lista-trabajos: sin payload (la sesión de subida no sale), resultado ni log. `anteriores`:
    // los intentos que terminaron mal antes de «Volver a intentar» (UX-41).
    select: {
      id: true, tipo: true, motor: true, estado: true, etapa: true, progreso: true, error: true, intentos: true, usaGpu: true, anteriores: true,
      creado: true, iniciado: true, terminado: true, proyectoId: true,
      proyecto: { select: { nombre: true, slug: true } },
    },
  } as const;
  const activos = ["corriendo", "pendiente", "pausado"];
  const [cola, historial] = await db.$transaction([
    db.trabajo.findMany({ ...comunes, where: { proyectoId, estado: { in: activos } } }),
    db.trabajo.findMany({ ...comunes, where: { proyectoId, estado: { notIn: activos } }, take: 200 }),
  ]);
  const trabajos = [...cola, ...historial];
  const latido = await db.sistema.findUnique({ where: { clave: "worker.latido" } });
  const ahora = Date.now();
  // `ahora` sólo sirve para la duración de lo que empezó y no terminó: si no hay nada así va fijo, para
  // que la respuesta sea idéntica mientras nada cambie y la pantalla no se repinte (useSondeo compara).
  const enCurso = trabajos.some((t) => t.iniciado && !t.terminado);
  return json({ trabajos, workerVivo: !!latido && ahora - new Date(latido.valor).getTime() < 60_000, ahora: enCurso ? ahora : 0, escritorio: ESCRITORIO });
}
