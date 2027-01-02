import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { exigirEstaPc } from "@/lib/solo-pc";
import { abrirAjustes } from "@/lib/tele-emulador";
import { apagarTele, encenderTele, estadoTele, instalarLaTele, quitarTele } from "@/lib/tele";

export const dynamic = "force-dynamic";

const HACER = { encender: () => encenderTele(), apagar: apagarTele, instalar: instalarLaTele, quitar: quitarTele, ajustes: () => abrirAjustes() };
const Pedido = z.object({ accion: z.enum(["encender", "apagar", "instalar", "quitar", "ajustes"]) }).strict();

/** La tele virtual: si está en esta computadora y si está encendida. Sólo desde esta computadora. */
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
    return json(await HACER[accion]());
  });
}
