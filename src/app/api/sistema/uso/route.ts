import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { memoConPlazo } from "@/lib/memo-plazo";
import { medirUso } from "@/lib/uso-equipo";

export const dynamic = "force-dynamic";

/** Una medida a la vez y compartida entre pestañas: en Windows cada una abre PowerShell. */
const medir = memoConPlazo(async () => {
  const [corriendo, ultimo] = await Promise.all([
    db.trabajo.findMany({
      where: { estado: "corriendo" },
      orderBy: { iniciado: "asc" },
      select: { id: true, tipo: true, usaGpu: true, log: true, workerId: true, proyecto: { select: { id: true, nombre: true } } },
    }),
    db.trabajo.findFirst({ where: { workerId: { not: null } }, orderBy: { iniciado: "desc" }, select: { workerId: true } }),
  ]);
  const uso = await medirUso({ enTarjeta: corriendo.find((t) => t.usaGpu) ?? null, workerId: corriendo[0]?.workerId ?? ultimo?.workerId ?? null });
  return { ...uso, trabajos: corriendo.map((t) => ({ id: t.id, tipo: t.tipo, usaTarjeta: t.usaGpu, proyecto: t.proyecto })) };
}, 3000);

/** GET /api/sistema/uso → cuánto usa el equipo ahora, cuánto es de Geeper y qué está haciendo. */
export async function GET() {
  return manejar(async () => json((await medir()).valor));
}
