import { z } from "zod";
import { hazlaToda } from "@/servicios/marketing/piloto";
import { Formato } from "@/lib/esquema";
import { json, manejar } from "@/lib/http";
import { avisarCambioDeCampanas } from "@/servicios/consola-dimerso/enviar";
import { preguntarAlProducto, traerLoReal, usarCaptura } from "@/lib/anuncios/producto-servicio";
import { generarVideo, prepararProyecto, proponerIdeas, varianteDeGancho, variantesDeTabla, vincular } from "@/servicios/anuncios/servicio";

export const dynamic = "force-dynamic";

const Accion = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("generar"), concepto: z.string().min(1) }),
  z.object({ tipo: z.literal("vincular"), concepto: z.string().min(1), proyecto: z.string().min(1).nullable() }),
  z.object({ tipo: z.literal("preparar"), concepto: z.string().min(1), formato: Formato.optional() }),
  z.object({ tipo: z.literal("ideas"), usarDatos: z.boolean().default(true) }),
  z.object({ tipo: z.literal("variante"), concepto: z.string().min(1), gancho: z.string().min(3).max(300) }),
  z.object({ tipo: z.literal("variantesTabla"), concepto: z.string().min(1) }),
  // Lo real del producto de Dimerso (content/v1): responden { ok, mensaje }, también si la consola falla.
  z.object({ tipo: z.literal("traerLoReal") }),
  z.object({ tipo: z.literal("hazlaToda") }),
  z.object({ tipo: z.literal("preguntarProducto"), afirmacion: z.string().min(1).max(40) }),
  z.object({ tipo: z.literal("usarCaptura"), captura: z.string().min(1).max(64), concepto: z.string().min(1) }),
]);

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const a = Accion.parse(await req.json());
    try {
      return await ejecutar(id, a);
    } finally {
      // También si falló a medias (la tabla guarda fila por fila): la consola ve lo que quedó.
      avisarCambioDeCampanas();
    }
  });
}

async function ejecutar(id: string, a: z.infer<typeof Accion>): Promise<Response> {
  if (a.tipo === "generar") {
    const p = await generarVideo(id, a.concepto);
    return json({ proyecto: { id: p.id } }, 201);
  }
  if (a.tipo === "vincular") {
    await vincular(id, a.concepto, a.proyecto);
    return json({ ok: true });
  }
  if (a.tipo === "ideas") return json(await proponerIdeas(id, a.usarDatos), 201);
  if (a.tipo === "variante") return json(await varianteDeGancho(id, a.concepto, a.gancho), 201);
  if (a.tipo === "variantesTabla") return json(await variantesDeTabla(id, a.concepto), 201);
  if (a.tipo === "traerLoReal") return json(await traerLoReal(id));
  if (a.tipo === "hazlaToda") return json(await hazlaToda(id));
  if (a.tipo === "preguntarProducto") return json(await preguntarAlProducto(id, a.afirmacion));
  if (a.tipo === "usarCaptura") return json(await usarCaptura(id, a.captura, a.concepto));
  return json(await prepararProyecto(id, a.concepto, a.formato));
}
