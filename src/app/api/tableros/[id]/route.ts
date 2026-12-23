import { json, jsonError, manejar } from "@/lib/http";
import { borrarTablero, guardarTablero, leerTablero } from "@/servicios/tableros";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const t = await leerTablero((await ctx.params).id);
    if (!t) return await jsonError("Ese tablero ya no está.", 404);
    return json({ tablero: t });
  });
}

/** Guarda el tablero entero (nombre y piezas). */
export async function PUT(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => json({ tablero: await guardarTablero((await ctx.params).id, await req.json()) }));
}

/** Borra el tablero; las imágenes siguen en la biblioteca. */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    if (!(await borrarTablero((await ctx.params).id))) throw new Error("Ese tablero ya no está.");
    return json({ ok: true });
  });
}
