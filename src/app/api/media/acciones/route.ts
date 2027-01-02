import { z } from "zod";
import { json, jsonError, manejar } from "@/lib/http";
import { accesoDirecto, appInstalable, desinstalar, mostrarCarpeta } from "@/servicios/media-acciones";
import { exigirEstaPc } from "@/lib/solo-pc";

export const dynamic = "force-dynamic";

const Pedido = z.object({ app: z.string().regex(/^[a-z0-9-]+$/), accion: z.enum(["carpeta", "acceso", "desinstalar"]) }).strict();

/** Lo que el menú de una app hace en esta PC: mostrar su carpeta, crear un acceso directo o desinstalarla. */
export async function POST(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    const { app, accion } = Pedido.parse(await req.json());
    const a = appInstalable(app);
    if (!a) return await jsonError("Esa app no está en Media", 404);
    await { carpeta: mostrarCarpeta, acceso: accesoDirecto, desinstalar }[accion](a);
    return json({ ok: true });
  });
}
