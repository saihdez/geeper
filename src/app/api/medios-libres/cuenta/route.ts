import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { conectarOpenverse, desconectarOpenverse, estadoOpenverse } from "@/servicios/medios-libres";

export const dynamic = "force-dynamic";

/** Cómo está la cuenta de Openverse; pregunta si ya se confirmó el correo. */
export async function GET() {
  return manejar(async () => json(await estadoOpenverse(true)));
}

/** Crea la cuenta gratis con el correo que escribió la persona. */
export async function POST(req: Request) {
  return manejar(async () => {
    await conectarOpenverse(z.object({ correo: z.string().max(200) }).parse(await req.json()).correo);
    return json(await estadoOpenverse(), 201);
  });
}

export async function DELETE() {
  return manejar(async () => {
    await desconectarOpenverse();
    return json(await estadoOpenverse());
  });
}
