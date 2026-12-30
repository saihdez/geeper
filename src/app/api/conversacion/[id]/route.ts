import { z } from "zod";
import { negocioDeEstilo } from "@/lib/estilo-negocio";
import { json, manejar } from "@/lib/http";
import { contextoNegocio } from "@/lib/memoria-disco";
import { borrarConversacion, idearDeGente, seguirConversacion } from "@/servicios/conversacion";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** «Dame ideas»: lo único que usa IA, y sólo al pulsarlo. */
export async function POST(req: Request, { params }: Ctx) {
  return manejar(async () => {
    const { usarDatos } = z.object({ usarDatos: z.boolean().default(true) }).parse(await req.json());
    const contexto = usarDatos ? contextoNegocio(await negocioDeEstilo(undefined), "temas") : null;
    return json(await idearDeGente((await params).id, { contexto }));
  });
}

/** Volver a mirarlo cada semana, o no. */
export async function PATCH(req: Request, { params }: Ctx) {
  return manejar(async () => {
    await seguirConversacion((await params).id, z.object({ seguir: z.boolean() }).parse(await req.json()).seguir);
    return json({ ok: true });
  });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  return manejar(async () => {
    await borrarConversacion((await params).id);
    return json({ ok: true });
  });
}
