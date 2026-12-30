import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { exigirEstaPc } from "@/lib/solo-pc";
import { apagarTele, encenderTele, estadoTele } from "@/lib/tele";

export const dynamic = "force-dynamic";

const Pedido = z.object({ accion: z.enum(["encender", "apagar"]) }).strict();

/** La tele virtual: si está en esta PC y si está encendida. Sólo desde esta PC. */
export async function GET(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    return json(await estadoTele());
  });
}

export async function POST(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    const { accion } = Pedido.parse(await req.json());
    return json(await (accion === "encender" ? encenderTele() : apagarTele()));
  });
}
