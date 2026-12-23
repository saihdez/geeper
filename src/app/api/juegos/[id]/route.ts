import { z } from "zod";
import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import { json, jsonError, manejar } from "@/lib/http";
import { borrarGrabacion, borrarJuego, faltaParaJuegos, leerJuego, listarGrabaciones, renombrarJuego } from "@/servicios/juegos";
import { IdJuego, PedidoCambio } from "@/lib/juegos-texto";

export const dynamic = "force-dynamic";

const TIPOS = ["juego.crear", "juego.cambiar", "juego.arreglar"];

async function trabajosDe(id: string) {
  const todos = await db.trabajo.findMany({
    where: { tipo: { in: TIPOS } },
    orderBy: { creado: "desc" },
    take: 60,
    select: { id: true, tipo: true, estado: true, etapa: true, progreso: true, error: true, payload: true, creado: true },
  });
  return todos.filter((t) => (t.payload as { juego?: unknown } | null)?.juego === id).slice(0, 10);
}

const enMarcha = (t: { estado: string }) => t.estado === "pendiente" || t.estado === "corriendo" || t.estado === "pausado";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const id = IdJuego.parse((await ctx.params).id);
    const meta = await leerJuego(id);
    return json({ juego: meta, grabaciones: await listarGrabaciones(id), trabajos: await trabajosDe(id), falta: faltaParaJuegos(meta.motor) });
  });
}

const Pedido = z.discriminatedUnion("accion", [
  PedidoCambio.extend({ accion: z.literal("cambiar") }),
  z.object({ accion: z.literal("arreglar") }),
  z.object({ accion: z.literal("renombrar"), titulo: z.string().trim().min(1).max(80) }),
  z.object({ accion: z.literal("borrar-grabacion"), nombre: z.string().max(120) }),
]);

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const id = IdJuego.parse((await ctx.params).id);
    const d = Pedido.parse(await req.json());
    const meta = await leerJuego(id);
    if (d.accion === "renombrar") return json({ juego: await renombrarJuego(id, d.titulo) });
    if (d.accion === "borrar-grabacion") {
      await borrarGrabacion(id, d.nombre);
      return json({ ok: true });
    }
    if ((await trabajosDe(id)).some(enMarcha)) return await jsonError("Este juego ya tiene un trabajo en marcha. Espera a que termine.", 409);
    const motor = d.accion === "cambiar" ? d.motor ?? meta.motor : meta.motor;
    const falta = faltaParaJuegos(motor);
    if (falta.length) return json({ error: falta.map((f) => f.que).join(" ") }, 400);
    const t = d.accion === "cambiar"
      ? await encolar(null, "juego.cambiar", { juego: id, cambio: d.cambio, motor })
      : await encolar(null, "juego.arreglar", { juego: id, motor });
    return json({ trabajo: t.id }, 202);
  });
}

export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const id = IdJuego.parse((await ctx.params).id);
    await leerJuego(id);
    if ((await trabajosDe(id)).some(enMarcha)) return await jsonError("No se puede borrar mientras se está haciendo. Cancélalo primero en «Trabajos».", 409);
    await borrarJuego(id);
    return json({ ok: true });
  });
}
