import { z } from "zod";
import { db } from "@/lib/db";
import { estilosDeNegocios, llevarEstiloAlNegocio, repartirIdentidades } from "@/lib/estilo-negocio";
import { clavePapeleraIdentidad } from "@/lib/eliminar-identidad";
import { json, jsonError, manejar } from "@/lib/http";
import { DatosPlantilla } from "@/lib/plantillas";
import { revisarRutasPlantilla } from "@/lib/plantillas-rutas";

export async function DELETE(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  return manejar(async () => {
    const { slug } = await ctx.params;
    if (!await db.plantilla.findUnique({ where: { slug } })) return jsonError("Esa identidad ya no existe.", 404);
    if ((await estilosDeNegocios()).has(slug)) return jsonError("Esta identidad pertenece a una marca. Puedes editarla en «Tu imagen».", 409);
    const clave = clavePapeleraIdentidad(slug);
    await db.sistema.upsert({ where: { clave }, create: { clave, valor: "1" }, update: {} });
    return json({ slug });
  });
}

export async function PATCH(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  return manejar(async () => {
    z.object({ accion: z.literal("restaurar") }).parse(await req.json());
    const { slug } = await ctx.params;
    const { count } = await db.sistema.deleteMany({ where: { clave: clavePapeleraIdentidad(slug) } });
    return count ? json({ slug }) : jsonError("Esa identidad ya no está en la papelera.", 404);
  });
}

/**
 * Edita una plantilla. El cuerpo es `{ nombre?, datos }` (editor visual) o los datos solos (formato
 * anterior, sigue valiendo). Los datos se validan enteros con su esquema.
 */
export async function PUT(req: Request, ctx: { params: Promise<{ slug: string }> }) {
  return manejar(async () => {
    const { slug } = await ctx.params;
    const cuerpo = (await req.json()) as Record<string, unknown>;
    const envuelto = cuerpo && typeof cuerpo === "object" && "datos" in cuerpo;
    const datos = DatosPlantilla.parse(envuelto ? cuerpo.datos : cuerpo);
    revisarRutasPlantilla(datos);
    const nombre = envuelto && cuerpo.nombre !== undefined ? z.string().trim().min(1).max(80).parse(cuerpo.nombre) : undefined;
    const antes = DatosPlantilla.safeParse((await db.plantilla.findUnique({ where: { slug } }))?.datos).data;
    const p = await db.plantilla.update({ where: { slug }, data: { datos, ...(nombre ? { nombre } : {}) } });
    // Si el negocio no se puede escribir, el estilo queda guardado igual.
    if (antes) await llevarEstiloAlNegocio(slug, antes, datos).catch((e: unknown) => console.error(e));
    await repartirIdentidades().catch((e: unknown) => console.error(e));
    return json({ plantilla: p });
  });
}
