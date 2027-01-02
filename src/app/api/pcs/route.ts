import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { exigirEstaPc } from "@/lib/solo-pc";
import { activar, ajustar, estadoPcs, olvidar, pedirCodigo, salir, unirse } from "@/servicios/pcs/equipo";

export const dynamic = "force-dynamic";

const Id = z.string().regex(/^[\w-]{1,64}$/);
const Accion = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("activar") }),
  z.object({ accion: z.literal("codigo") }),
  z.object({ accion: z.literal("unirse"), id: Id, codigo: z.string().max(40) }),
  z.object({ accion: z.literal("ajustar"), ayudar: z.boolean().optional(), repartir: z.boolean().optional() }),
  z.object({ accion: z.literal("olvidar"), id: Id }),
  z.object({ accion: z.literal("salir") }),
]);

export async function GET(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    return json(await estadoPcs());
  });
}

export async function POST(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    const a = Accion.parse(await req.json());
    if (a.accion === "activar") return json(await activar());
    if (a.accion === "codigo") return json(pedirCodigo());
    if (a.accion === "unirse") await unirse(a.id, a.codigo);
    else if (a.accion === "ajustar") ajustar({ ...(a.ayudar !== undefined && { ayudar: a.ayudar }), ...(a.repartir !== undefined && { repartir: a.repartir }) });
    else if (a.accion === "olvidar") olvidar(a.id);
    else await salir();
    return json({ ok: true });
  });
}
