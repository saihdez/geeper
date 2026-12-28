import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { elegirModelo, modeloElegido, opcionesDe } from "@/servicios/modelos-ia";
import { esTareaIa, TAREAS_IA } from "@/lib/modelos-ia-tareas";

export const dynamic = "force-dynamic";

const Tarea = z.string().refine(esTareaIa, "Tarea desconocida");

/** Los modelos disponibles de una tarea y el elegido. */
export async function GET(req: Request) {
  return manejar(async () => {
    const tarea = Tarea.parse(new URL(req.url).searchParams.get("tarea") ?? "");
    const opciones = await opcionesDe(tarea);
    const guardado = await modeloElegido(tarea);
    // Si lo elegido ya no está (se borró el modelo, Docker apagado), se vuelve a lo automático.
    const elegido = opciones.some((o) => o.id === guardado) ? guardado : "auto";
    return json({ opciones, elegido, sustituido: guardado !== elegido, fija: TAREAS_IA[tarea].tipo === "fijo" });
  });
}

export async function POST(req: Request) {
  return manejar(async () => {
    const d = z.object({ tarea: Tarea, modelo: z.string().min(1).max(200) }).strict().parse(await req.json());
    await elegirModelo(d.tarea, d.modelo);
    return json({ ok: true });
  });
}
