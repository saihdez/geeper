import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { almacenamiento, borrarVersionesAnteriores } from "@/lib/media-almacenamiento";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return manejar(async () => json(await almacenamiento(new URL(req.url).searchParams.get("revisar") === "1")));
}

const Pedido = z.object({ accion: z.literal("borrar-anteriores") });

export async function POST(req: Request) {
  return manejar(async () => {
    Pedido.parse(await req.json());
    return json({ liberado: await borrarVersionesAnteriores() });
  });
}
