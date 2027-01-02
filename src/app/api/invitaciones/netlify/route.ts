import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { conectarNetlify, desconectarNetlify, estadoNetlify } from "@/servicios/marketing/netlify";

export const dynamic = "force-dynamic";

/** Si hay cuenta de Netlify conectada (no dice la llave). */
export async function GET() {
  return manejar(async () => json(estadoNetlify()));
}

/** Conecta la cuenta con una llave personal de Netlify (se comprueba y se guarda cifrada). */
export async function POST(req: Request) {
  return manejar(async () => {
    const { llave } = z.object({ llave: z.string().min(1).max(200) }).parse(await req.json());
    await conectarNetlify(llave);
    return json(estadoNetlify());
  });
}

export async function DELETE() {
  return manejar(async () => {
    await desconectarNetlify();
    return json(estadoNetlify());
  });
}
