import { json, jsonError, manejar } from "@/lib/http";
import { guardarTablero, leerTablero } from "@/servicios/tableros";
import { eliminar } from "@/servicios/papelera";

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

/** Manda el tablero a la papelera; las imágenes siguen en la biblioteca. */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    await eliminar(`tableros:${(await ctx.params).id}`);
    return json({ ok: true });
  });
}
