import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { crearDiagnostico, listarDiagnosticos, PedidoDiagnostico, ponerVigila, vigilaPaginas } from "@/servicios/diagnostico";

export const dynamic = "force-dynamic";

export async function GET() {
  return manejar(async () => json({ diagnosticos: await listarDiagnosticos(), vigila: await vigilaPaginas() }));
}

export async function POST(req: Request) {
  return manejar(async () => json(await crearDiagnostico(PedidoDiagnostico.parse(await req.json())), 201));
}

/** Prende o apaga la revisión semanal de las páginas de los negocios. */
export async function PUT(req: Request) {
  return manejar(async () => {
    await ponerVigila(z.object({ vigila: z.boolean() }).parse(await req.json()).vigila);
    return json({ ok: true });
  });
}
