import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { exigirEstaPc } from "@/lib/solo-pc";
import { activarAvisos, avisarTelefono, conectar, desconectar, empezarInstalacion, estadoTelefono, fijarDireccion, preguntarTelefono } from "@/servicios/telefono";

export const dynamic = "force-dynamic";

const Accion = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("instalar") }),
  z.object({ accion: z.literal("conectar") }),
  z.object({ accion: z.literal("fijar") }),
  z.object({ accion: z.literal("probar") }),
  z.object({ accion: z.literal("avisos"), activos: z.boolean() }),
  z.object({ accion: z.literal("quitar"), id: z.string().regex(/^[\w-]{1,64}$/) }),
]);

export async function GET(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    return json(await estadoTelefono());
  });
}

export async function POST(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    const a = Accion.parse(await req.json());
    if (a.accion === "conectar") return json(await conectar());
    if (a.accion === "fijar") return json(await fijarDireccion());
    if (a.accion === "probar") {
      void avisarTelefono("Así te van a llegar los avisos.", "ok");
      return json({ respuesta: await preguntarTelefono("¿Te llegó esta pregunta de Geeper?", { si: "Sí, me llegó", no: "No", segundos: 60, signal: req.signal, siempre: true }) });
    }
    if (a.accion === "instalar") empezarInstalacion();
    else if (a.accion === "avisos") activarAvisos(a.activos);
    else await desconectar(a.id);
    return json({ ok: true });
  });
}
