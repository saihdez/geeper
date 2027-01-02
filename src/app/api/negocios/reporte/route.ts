import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { reporteDesdeLaBase } from "@/lib/marketing/reporte";
import { leerNegocios } from "@/lib/perfil-disco";

export const dynamic = "force-dynamic";

/** «Cómo le va» a un negocio en un mes (?negocio=&mes=AAAA-MM). Sólo lee. */
export async function GET(req: Request) {
  return manejar(async () => {
    const q = new URL(req.url).searchParams;
    const negocio = z.string().min(1).max(60).parse(q.get("negocio"));
    const mes = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).parse(q.get("mes"));
    const n = leerNegocios().negocios.find((x) => x.id === negocio);
    if (!n) throw new Error("Ese negocio ya no existe. Recarga la página.");
    return json({ negocio: { id: n.id, nombre: n.nombre }, reporte: await reporteDesdeLaBase(negocio, mes) });
  });
}
