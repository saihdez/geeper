import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { revisarWan2gp } from "@/lib/instalar-wan2gp";
import { PedidoMusica } from "@/servicios/musica-ia";

/** Encola «Crear música para este video» (ACE-Step en Wan2GP; usa toda la tarjeta de video). */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const pedido = PedidoMusica.parse(await req.json());
    const fila = await db.proyecto.findUniqueOrThrow({ where: { id } });
    if (fila.versionActual < 1) throw new Error("El video todavía no está armado.");
    const w = revisarWan2gp();
    if (w.falta) throw new Error("Para crear música falta instalar Wan2GP: Sistema → «Wan2GP (animar escenas)» → «Instalar con un clic».");
    const yaVa = await db.trabajo.findFirst({ where: { proyectoId: id, tipo: "musica.generar", estado: { in: ["pendiente", "corriendo"] } } });
    if (yaVa) throw new Error("Ya se está creando una canción para este video: espera a que termine.");
    const t = await encolar(id, "musica.generar", { pedido });
    return json({ trabajo: t.id }, 202);
  });
}
