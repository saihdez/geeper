import { z } from "zod";
import { json, jsonError, manejar } from "@/lib/http";
import { guardarInvitacion, leerInvitacion, ponerUrlPublica, ponerVistaPrevia } from "@/lib/invitaciones/construir";
import { leerFormulario } from "@/lib/invitaciones/formulario";
import { eliminar } from "@/servicios/papelera";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ slug: string }> };

export async function GET(_req: Request, ctx: Ctx) {
  return manejar(async () => json({ invitacion: await leerInvitacion((await ctx.params).slug) }));
}

/** Cambiar datos (mismo multipart que al crear): se rehace todo desde el json. */
export async function PUT(req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { slug } = await ctx.params;
    const { datos, subidas, base } = await leerFormulario(req);
    // El formulario se abrió con otra versión: guardar pisaría lo que cambió después (otra pestaña, Google Forms, el asistente).
    if (base && (await leerInvitacion(slug)).actualizada !== base) {
      return jsonError("La invitación cambió mientras la editabas (en otra pestaña, por Google Forms o por el asistente). Recarga la página para ver lo último y vuelve a hacer tu cambio: así no se pierde nada.", 409);
    }
    const { avisos } = await guardarInvitacion(datos, subidas, slug);
    return json({ slug, avisos });
  });
}

/**
 * Dirección donde quedó publicada (o `null` para quitarla): rehace el QR y la vista previa.
 * Con `{ vistaPrevia }`: la imagen del enlace en WhatsApp (portada o QR con dibujo).
 */
export async function PATCH(req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { slug } = await ctx.params;
    const cuerpo: unknown = await req.json();
    const vp = z.object({ vistaPrevia: z.enum(["sobre", "portada", "qr"]) }).safeParse(cuerpo);
    if (vp.success) {
      const { inv, avisos } = await ponerVistaPrevia(slug, vp.data.vistaPrevia);
      return json({ invitacion: inv, avisos });
    }
    const { urlPublica } = z.object({ urlPublica: z.string().trim().nullable() }).parse(cuerpo);
    const { inv, avisos } = await ponerUrlPublica(slug, urlPublica || null);
    return json({ invitacion: inv, avisos });
  });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  return manejar(async () => {
    await eliminar(`invitaciones:${(await ctx.params).slug}`);
    return json({ ok: true });
  });
}
