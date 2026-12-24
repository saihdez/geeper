import { z } from "zod";
import { existsSync } from "node:fs";
import { PYTHON_CLIPS } from "@/lib/fuentes";
import { json, manejar } from "@/lib/http";
import { ideasDeTema } from "@/servicios/ideas-tema";
import { negocioDeEstilo } from "@/lib/estilo-negocio";
import { contextoNegocio } from "@/lib/memoria-disco";

export const dynamic = "force-dynamic";

/** Buscar en YouTube necesita lo mismo que «Clips»; sin eso, la pantalla no ofrece las ideas. */
export async function GET() {
  return json({ disponible: existsSync(PYTHON_CLIPS) });
}

const Pedido = z.object({ consulta: z.string().trim().min(3, "Escribe al menos una palabra").max(80), usarDatos: z.boolean().default(true), plantilla: z.string().optional() });

export async function POST(req: Request) {
  return manejar(async () => {
    const { consulta, usarDatos, plantilla } = Pedido.parse(await req.json());
    const contexto = usarDatos ? contextoNegocio(await negocioDeEstilo(plantilla), "temas") : null;
    return json({ ideas: await ideasDeTema(consulta, { contexto }) });
  });
}
