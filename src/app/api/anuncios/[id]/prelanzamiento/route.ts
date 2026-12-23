import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { contextoNegocio, negocioDeMarca } from "@/lib/memoria-disco";
import { leerCampana } from "@/servicios/anuncios/servicio";
import { guardarPrelanzamiento, leerPrelanzamiento } from "@/lib/anuncios/prelanzamiento/almacen";
import { Numeros } from "@/lib/anuncios/prelanzamiento/economia";
import { armarPanel, convocarJunta } from "@/servicios/anuncios/prelanzamiento/junta";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { id } = await ctx.params;
    await leerCampana(id);
    return json({ prelanzamiento: await leerPrelanzamiento(id) });
  });
}

const Cambio = z.object({
  minCompra: z.number().min(0).max(1).optional(),
  numeros: Numeros.nullable().optional(),
  respuestasPrecio: z.string().max(50_000).optional(),
});

/** Guarda lo que la persona escribió (los números, las respuestas de precio, el mínimo de compra). */
export async function PUT(req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { id } = await ctx.params;
    await leerCampana(id);
    const c = Cambio.parse(await req.json());
    const actual = await leerPrelanzamiento(id);
    const nuevo = { ...actual, ...(c.minCompra !== undefined ? { minCompra: c.minCompra } : {}), ...(c.numeros !== undefined ? { numeros: c.numeros } : {}), ...(c.respuestasPrecio !== undefined ? { respuestasPrecio: c.respuestasPrecio } : {}) };
    await guardarPrelanzamiento(id, nuevo);
    return json({ prelanzamiento: nuevo });
  });
}

const Accion = z.object({ accion: z.enum(["junta", "panel"]) });

/**
 * «Convocar la junta» y «Armar el panel»: sólo cuando la persona lo pulsa. Nemotron primero y, si no
 * responde, la IA local (que toma la tarjeta sin esperar: si está ocupada, lo dice).
 */
export async function POST(req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const { accion } = Accion.parse(await req.json());
    const { datos } = await leerCampana(id);
    const actual = await leerPrelanzamiento(id);
    const precio = actual.numeros?.precio ?? null;
    // Lo que hace diferente al negocio que se llama como la marca; con un producto de Dimerso, sólo su ficha.
    const delDueno = datos.brief.productoDimerso ? undefined : contextoNegocio(negocioDeMarca(datos.brief.marca), "anuncios")?.datos.lo_que_dice_el_dueno;
    const nuevo = accion === "junta"
      ? { ...actual, junta: await convocarJunta(datos, precio, {}, delDueno) }
      : { ...actual, panel: await armarPanel(datos, precio, undefined, {}, delDueno) };
    await guardarPrelanzamiento(id, nuevo);
    return json({ prelanzamiento: nuevo });
  });
}
