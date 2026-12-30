import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { estadoIslote, pedirIslote } from "@/lib/islote";
import { exigirEstaPc } from "@/lib/solo-pc";

export const dynamic = "force-dynamic";

const Pedido = z.object({ accion: z.enum(["mostrar", "apagar"]) }).strict();

/** La isla del borde de arriba de la pantalla: si está instalada y si está abierta. Sólo desde esta PC. */
export async function GET(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    return json(await estadoIslote());
  });
}

export async function POST(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    return json(await pedirIslote(Pedido.parse(await req.json()).accion));
  });
}
