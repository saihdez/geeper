import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { anotar, GEEPER, leerRecuerdo, olvidar } from "@/lib/programa-notas";

export const dynamic = "force-dynamic";

const Pedido = z.object({ accion: z.enum(["anotar", "olvidar"]), nota: z.string().trim().min(1).max(1000) }).strict();

/** Lo que la persona pidió recordar en Geeper («Recuerda que…»). */
export async function GET() {
  return manejar(async () => json({ notas: leerRecuerdo(GEEPER).notas }));
}

export async function POST(req: Request) {
  return manejar(async () => {
    const d = Pedido.parse(await req.json());
    (d.accion === "anotar" ? anotar : olvidar)(GEEPER, d.nota);
    return json({ notas: leerRecuerdo(GEEPER).notas });
  });
}
