import { db } from "@/lib/db";
import { listaConsola } from "@/lib/consola";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

/** «Tus juegos de consola»: los juegos abiertos y los trabajos que los están abriendo. */
export async function GET() {
  return manejar(async () => {
    const [juegos, trabajos] = await Promise.all([
      listaConsola(),
      db.trabajo.findMany({
        where: { tipo: "consola.abrir" },
        orderBy: { creado: "desc" },
        take: 20,
        select: { id: true, estado: true, etapa: true, progreso: true, error: true, payload: true, creado: true },
      }),
    ]);
    return json({ juegos, trabajos });
  });
}
