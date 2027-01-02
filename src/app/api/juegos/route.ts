import { z } from "zod";
import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { conNegocio } from "@/lib/pertenencia";
import { crearJuego, faltaParaJuegos, listarJuegos } from "@/servicios/juegos";
import { PedidoJuego } from "@/lib/juegos-texto";

export const dynamic = "force-dynamic";

const TIPOS = ["juego.crear", "juego.cambiar", "juego.arreglar", "juego.instalar"];

/** «Juegos»: qué falta, los juegos hechos y los últimos trabajos de juegos. */
export async function GET() {
  return manejar(async () => {
    const trabajos = await db.trabajo.findMany({
      where: { tipo: { in: TIPOS } },
      orderBy: { creado: "desc" },
      take: 30,
      select: { id: true, tipo: true, estado: true, etapa: true, progreso: true, error: true, payload: true, creado: true },
    });
    return json({ falta: faltaParaJuegos("calidad"), faltaRapido: faltaParaJuegos("rapido"), juegos: conNegocio(await listarJuegos(), (j) => `juegos:${j.id}`), trabajos });
  });
}

const Pedido = z.union([z.object({ accion: z.literal("instalar") }), PedidoJuego.extend({ accion: z.literal("crear") })]);

/** Crear un juego (va a la cola: toma toda la tarjeta) o preparar lo que falta para crearlos. */
export async function POST(req: Request) {
  return manejar(async () => {
    const d = Pedido.parse(await req.json());
    if (d.accion === "instalar") {
      const t = await encolar(null, "juego.instalar", {});
      return json({ trabajo: t.id }, 202);
    }
    const falta = faltaParaJuegos(d.motor);
    if (falta.length) return json({ error: falta.map((f) => f.que).join(" ") }, 400);
    const meta = await crearJuego(d);
    const t = await encolar(null, "juego.crear", { juego: meta.id, motor: d.motor });
    return json({ juego: meta.id, trabajo: t.id }, 202);
  });
}
