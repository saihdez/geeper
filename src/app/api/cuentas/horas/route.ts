import { db } from "@/lib/db";
import { ordenar } from "@/lib/estadisticas/cifras";
import { videosPublicados } from "@/lib/estadisticas/vista";
import { json, manejar } from "@/lib/http";
import { ajustePropio, sugerirHora } from "@/lib/mejor-hora";
import type { IdRed } from "@/servicios/redes/tipos";

export const dynamic = "force-dynamic";

/** «A buena hora»: por cuenta conectada, cuándo conviene que salga lo próximo, sin repetir un día ya ocupado. */
export async function GET() {
  return manejar(async () => {
    const ahora = new Date();
    const ayer = new Date(ahora.getTime() - 86_400_000);
    const [cuentas, videos, ocupadas] = await Promise.all([
      db.cuenta.findMany({ where: { estado: "conectada" }, select: { id: true, red: true } }),
      videosPublicados(ahora),
      db.publicacion.findMany({
        where: { estado: { notIn: ["cancelada", "fallida", "borrador"] }, OR: [{ programada: { gt: ayer } }, { publicadaEn: { gt: ayer } }] },
        select: { cuentaId: true, programada: true, publicadaEn: true },
      }),
    ]);
    const medidos = ordenar(videos, ahora).filter((v) => !v.r.pocosDatos);
    return json({
      porCuenta: Object.fromEntries(cuentas.map((c) => {
        const propio = ajustePropio(medidos.filter((v) => v.idCuenta === c.id).map((v) => ({ publicada: v.publicada, vistasPorDia: v.r.vistasPorDia })));
        const suyas = ocupadas.filter((o) => o.cuentaId === c.id).map((o) => o.programada ?? o.publicadaEn!);
        const s = sugerirHora({ red: c.red as IdRed, ahora, ocupadas: suyas, propio });
        return [c.id, { cuando: s.cuando.toISOString(), porque: s.porque }];
      })),
    });
  });
}
