import { json, manejar } from "@/lib/http";
import { crearDiagnostico, listarDiagnosticos, PedidoDiagnostico } from "@/servicios/diagnostico";

export const dynamic = "force-dynamic";

export async function GET() {
  return manejar(async () => json({ diagnosticos: await listarDiagnosticos() }));
}

export async function POST(req: Request) {
  return manejar(async () => json(await crearDiagnostico(PedidoDiagnostico.parse(await req.json())), 201));
}
