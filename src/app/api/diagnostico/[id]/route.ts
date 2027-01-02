import { getLocale } from "next-intl/server";
import { z } from "zod";
import { negocioDeEstilo } from "@/lib/estilo-negocio";
import { json, manejar } from "@/lib/http";
import { contextoNegocio } from "@/lib/memoria-disco";
import { borrarDiagnostico, idearDiagnostico } from "@/servicios/diagnostico";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** «Dame ideas»: lo único que usa IA, y sólo al pulsarlo. */
export async function POST(req: Request, { params }: Ctx) {
  return manejar(async () => {
    const { usarDatos } = z.object({ usarDatos: z.boolean().default(true) }).parse(await req.json());
    const contexto = usarDatos ? contextoNegocio(await negocioDeEstilo(undefined), "temas") : null;
    return json(await idearDiagnostico((await params).id, await getLocale(), { contexto }));
  });
}

export async function DELETE(_req: Request, { params }: Ctx) {
  return manejar(async () => {
    await borrarDiagnostico((await params).id);
    return json({ ok: true });
  });
}
