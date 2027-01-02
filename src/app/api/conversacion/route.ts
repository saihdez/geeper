import { json, manejar } from "@/lib/http";
import { listarConversaciones, mirarTema, PedidoConversacion } from "@/servicios/conversacion";

export const dynamic = "force-dynamic";

export async function GET() {
  return manejar(async () => json({ temas: await listarConversaciones() }));
}

/** Mira un tema ahora (unos 15 segundos). */
export async function POST(req: Request) {
  return manejar(async () => json(await mirarTema(PedidoConversacion.parse(await req.json())), 201));
}
