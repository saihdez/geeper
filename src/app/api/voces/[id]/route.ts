import { z } from "zod";
import { cambiarVozAvatar, listarAvatares } from "@/lib/avatares";
import { json, manejar } from "@/lib/http";
import { borrarVoz, editarVoz, MAX_DESCRIPCION } from "@/lib/voces";

export const dynamic = "force-dynamic";

const Id = z.string().regex(/^[a-z0-9-]+$/, "Voz inválida");

/** Los avatares que hablan con esta voz de la biblioteca. */
async function avataresCon(id: string) {
  return (await listarAvatares()).filter((a) => a.voz?.motor === "voxcpm" && a.voz.voz === id);
}

/** Cambia el nombre o la descripción de una voz guardada; los avatares que la usan ven el nombre nuevo. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const id = Id.parse((await ctx.params).id);
    const d = z.object({
      nombre: z.string().trim().min(1, "Ponle un nombre a la voz.").max(60).optional(),
      descripcion: z.string().trim().max(MAX_DESCRIPCION).optional(),
    }).parse(await req.json());
    const voz = await editarVoz(id, d);
    if (d.nombre) for (const a of await avataresCon(id)) await cambiarVozAvatar(a.id, { motor: "voxcpm", voz: id, nombre: voz.nombre });
    return json({ voz });
  });
}

/** Quita la voz de la biblioteca. Los avatares que la usaban quedan sin voz (se elige otra al editarlos). */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const id = Id.parse((await ctx.params).id);
    const usan = await avataresCon(id);
    await borrarVoz(id);
    for (const a of usan) await cambiarVozAvatar(a.id, null);
    return json({ ok: true, avatares: usan.map((a) => a.nombre) });
  });
}
