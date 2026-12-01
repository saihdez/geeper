import { z } from "zod";
import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { hubListo, listaProgramas, PIP_PROGRAMAS } from "@/lib/programas";

export const dynamic = "force-dynamic";

const TIPOS = ["programa.instalar", "programa.correr", "programa.tarjeta"];

/** «Programas»: si CLI-Hub está listo, el catálogo (con lo instalado) y los últimos trabajos con programas. */
export async function GET() {
  return manejar(async () => {
    const listo = hubListo();
    const trabajos = await db.trabajo.findMany({
      where: { tipo: { in: TIPOS } },
      orderBy: { creado: "desc" },
      take: 20,
      select: { id: true, tipo: true, estado: true, etapa: true, error: true, resultado: true, payload: true, creado: true },
    });
    let programas: Awaited<ReturnType<typeof listaProgramas>> = [];
    let aviso: string | null = null;
    if (listo) {
      try {
        programas = await listaProgramas();
      } catch {
        aviso = "No pude leer el catálogo de programas (¿sin internet?). Prueba otra vez en un rato.";
      }
    }
    return json({ listo, programas, aviso, trabajos, pip: PIP_PROGRAMAS });
  });
}

/** Preparar CLI-Hub (una vez): va por la cola, como instalar un programa. */
export async function POST(req: Request) {
  return manejar(async () => {
    z.object({ accion: z.literal("preparar") }).parse(await req.json());
    const t = await encolar(null, "programa.instalar", { programa: null });
    return json({ trabajo: t.id }, 202);
  });
}
