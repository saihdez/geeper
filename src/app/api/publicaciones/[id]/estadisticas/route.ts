import { z } from "zod";
import { avisarCambioDeCampanas } from "@/servicios/consola-dimerso/enviar";
import { db } from "@/lib/db";
import { anotarAMano } from "@/lib/estadisticas/cifras";
import { json, manejar } from "@/lib/http";

const Cifra = z.number().int().min(0).max(1_000_000_000).nullable();
const Pedido = z.strictObject({ vistas: Cifra, meGusta: Cifra, comentarios: Cifra, compartidos: Cifra });

/**
 * Cifras anotadas a mano (donde la red no deja leerlas). Reemplazan las cuatro y la fuente queda
 * «manual»; si después la red da una, la de la red gana para ese campo (cifras.ts, mezclarDeRed).
 */
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const cifras = Pedido.parse(await req.json());
    const pub = await db.publicacion.findUniqueOrThrow({ where: { id }, select: { estado: true, publicadaEn: true, actualizado: true } });
    if (pub.estado !== "publicada") throw new Error("Sólo se anotan números de un video ya publicado.");
    const fila = await db.publicacion.update({
      where: { id },
      // `actualizado` cambia al guardar: la fecha de publicada se fija antes de perderla.
      data: { ...anotarAMano(cifras, new Date()), publicadaEn: pub.publicadaEn ?? pub.actualizado },
      select: { id: true, vistas: true, meGusta: true, comentarios: true, compartidos: true, estadisticasFuente: true, estadisticasMedidas: true },
    });
    avisarCambioDeCampanas();
    return json({ publicacion: fila });
  });
}
