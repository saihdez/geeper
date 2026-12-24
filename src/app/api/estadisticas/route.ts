import { db } from "@/lib/db";
import { porRed } from "@/lib/estadisticas/cifras";
import { leerUltimo, refrescarAhora } from "@/servicios/estadisticas/refrescar";
import { videosPublicados } from "@/lib/estadisticas/vista";
import { json, manejar } from "@/lib/http";
import { leerReporte } from "@/lib/reporte-disco";
import { obtenerRed } from "@/servicios/redes/index";

export const dynamic = "force-dynamic";

/**
 * «Cómo les fue»: los videos publicados de cada red, de mejor a peor por vistas por día, con la última
 * lectura y las cuentas a las que les falta un permiso para alguna cifra. Sin enlaces que no sean https.
 */
export async function GET() {
  return manejar(async () => {
    const ahora = new Date();
    const [videos, ultimo, cuentas] = await Promise.all([
      videosPublicados(ahora),
      leerUltimo(),
      db.cuenta.findMany({ where: { estado: { not: "desconectada" } }, select: { id: true, red: true, usuario: true, alias: true, scopes: true, estado: true } }),
    ]);
    const grupos = porRed(videos, ahora).map((g) => ({
      red: g.red,
      nombre: obtenerRed(g.red).nombre,
      videos: g.videos.map((v) => ({
        id: v.id, negocioId: v.negocioId, titulo: v.titulo, url: v.url ?? null, cuenta: v.cuenta, publicada: v.publicada,
        vistas: v.r.vistas, vistasPorDia: v.r.vistasPorDia, interaccion: v.r.interaccion, pocosDatos: v.r.pocosDatos,
        meGusta: v.estadisticas?.meGusta ?? null, comentarios: v.estadisticas?.comentarios ?? null, compartidos: v.estadisticas?.compartidos ?? null,
        fuente: v.estadisticas?.fuente ?? null, medidas: v.estadisticas?.medidas ?? null,
      })),
    }));
    const avisos = cuentas.flatMap((c) => {
      const texto = c.estado === "reconectar" ? "Hay que reconectarla para leer sus números." : obtenerRed(c.red).permisoEstadisticas?.(c.scopes);
      return texto ? [{ cuenta: c.alias?.trim() || c.usuario, red: obtenerRed(c.red).nombre, texto }] : [];
    });
    return json({ grupos, ultimo, avisos, reporte: await leerReporte() });
  });
}

/** «Actualizar números»: lee ya de las redes (sin pasar por la tarjeta de video ni por la cola). */
export async function POST() {
  return manejar(async () => json({ resultado: await refrescarAhora() }));
}
