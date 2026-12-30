import { randomBytes } from "node:crypto";
import { z } from "zod";
import { cambiarVozAvatar, deshacerRetoque, elegirRetoque, leerAvatar, PedidoMejoraZ, renombrarAvatar, vistaAvatar, VozAvatar } from "@/lib/avatares";
import { versionBlender } from "@/lib/blender";
import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { revisarWan2gp } from "@/lib/instalar-wan2gp";
import { listoFoto3d } from "@/servicios/foto3d";
import { eliminar } from "@/servicios/papelera";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Lo que le está pasando al retrato de este avatar: retocarlo o mejorarlo (los dos dejan opciones). */
const retoques = (id: string) =>
  db.trabajo.findMany({ where: { tipo: { in: ["avatar.retocar", "avatar.mejorar"] }, estado: { in: ["pendiente", "corriendo", "fallido"] } }, orderBy: { creado: "desc" }, take: 20, select: { id: true, tipo: true, estado: true, etapa: true, progreso: true, error: true, payload: true, creado: true } })
    .then((ts) => ts.filter((t) => (t.payload as { avatar?: string }).avatar === id));

export async function GET(_: Request, ctx: Ctx) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const ts = await retoques(id);
    const a = await leerAvatar(id);
    // Un retoque fallido sólo importa si es más nuevo que el último cambio del avatar.
    const vivos = ts.filter((t) => t.estado !== "fallido" || t.creado.toISOString() > a.actualizado);
    return json({ avatar: vistaAvatar(a), trabajos: vivos.map((t) => ({ id: t.id, tipo: t.tipo, estado: t.estado, etapa: t.etapa, progreso: t.progreso, error: t.error, instruccion: (t.payload as { instruccion?: string }).instruccion ?? "" })) });
  });
}

/** Pide su modelo 3D con movimientos (avatar3d.ts), si está todo instalado y no hay otro en camino. */
async function pedir3d(id: string) {
  await leerAvatar(id);
  if (revisarWan2gp().falta) throw new Error("Falta instalar Wan2GP: ve a Sistema y pulsa «Instalar» en «Wan2GP».");
  if (!listoFoto3d().comfyui) throw new Error("Falta instalar ComfyUI: ve a Sistema y pulsa «Instalar» en «ComfyUI».");
  if (!(await versionBlender())) throw new Error("Falta Blender: instálalo con un clic en Sistema.");
  const vivos = await db.trabajo.findMany({ where: { tipo: "avatar.3d", estado: { in: ["pendiente", "corriendo", "pausado"] } }, select: { payload: true } });
  if (vivos.some((t) => (t.payload as { avatar?: string }).avatar === id)) throw new Error("Su modelo 3D ya está en camino: espera a que termine.");
  return encolar(null, "avatar.3d", { avatar: id, pedido: randomBytes(6).toString("hex") });
}

/** Retocar con una instrucción («ponle lentes») o mejorar el retrato (`mejorar`): encola uno u otro. */
export async function POST(req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const cuerpo: unknown = await req.json();
    if (z.object({ en3d: z.literal(true) }).safeParse(cuerpo).success) return json({ trabajo: (await pedir3d(id)).id }, 201);
    const d = z.object({
      instruccion: z.string().trim().min(3).max(400).optional(),
      semilla: z.number().int().min(0).optional(),
      /** Mejorar el retrato (ampliarlo): pasada corta, no usa la tarjeta. */
      mejorar: PedidoMejoraZ.optional(),
    }).refine((x) => !!x.mejorar !== !!x.instruccion, { message: "Escribe qué quieres cambiar" }).parse(cuerpo);
    await leerAvatar(id);
    if (!d.mejorar && revisarWan2gp().falta) throw new Error("Falta instalar Wan2GP: ve a Sistema y pulsa «Instalar» en «Wan2GP».");
    if ((await retoques(id)).some((t) => t.estado !== "fallido")) throw new Error("Ya hay un cambio de retrato en curso para este avatar: espera a que termine.");
    const t = d.mejorar
      ? await encolar(null, "avatar.mejorar", { avatar: id, mejorar: d.mejorar })
      : await encolar(null, "avatar.retocar", { avatar: id, instruccion: d.instruccion!, semilla: d.semilla });
    return json({ trabajo: t.id }, 201);
  });
}

/** Renombrar, cambiar la voz, elegir una opción del retoque (o quedarse con el actual) o deshacer el último. */
export async function PATCH(req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const d = z
      .union([
        z.object({ nombre: z.string() }),
        z.object({ deshacer: z.literal(true) }),
        z.object({ voz: VozAvatar.nullable() }),
        z.object({ elegirRetoque: z.number().int().min(1).max(9).nullable() }),
      ])
      .parse(await req.json());
    const a = "nombre" in d ? await renombrarAvatar(id, d.nombre)
      : "voz" in d ? await cambiarVozAvatar(id, d.voz)
      : "elegirRetoque" in d ? await elegirRetoque(id, d.elegirRetoque)
      : await deshacerRetoque(id);
    return json({ avatar: vistaAvatar(a) });
  });
}

export async function DELETE(_: Request, ctx: Ctx) {
  return manejar(async () => {
    await eliminar(`avatares:${(await ctx.params).id}`);
    return json({ ok: true });
  });
}
