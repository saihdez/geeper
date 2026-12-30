import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { exigirEstaPc } from "@/lib/solo-pc";
import { consultarConectores } from "@/servicios/geepy-conectores";

export const dynamic = "force-dynamic";

const Pedido = z.object({ consulta: z.string().trim().min(3).max(1500), antes: z.string().max(4000).optional() });

/** Mira en el correo, el calendario o los archivos de la persona (sólo lectura). Sólo desde la PC: son sus cuentas. */
export async function POST(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    return json({ texto: await consultarConectores(Pedido.parse(await req.json()), req.signal) });
  });
}
