import { z } from "zod";
import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { VOCES_ZONOS } from "@/lib/voces-estudio";
import { faltaEnInstalacion, instalacionWan2gp } from "@/lib/wan2gp";

export const dynamic = "force-dynamic";

/** Encola las muestras de las voces de estudio de un idioma (una sola carga del modelo, usa la tarjeta). */
export async function POST(req: Request) {
  return manejar(async () => {
    const { idioma } = z.object({ idioma: z.string().refine((i) => i in VOCES_ZONOS, "No hay voces de estudio en ese idioma") }).parse(await req.json());
    if (faltaEnInstalacion(instalacionWan2gp())) throw new Error("Las voces de estudio necesitan Wan2GP: instálalo desde Sistema.");
    const enCurso = await db.trabajo.findFirst({ where: { tipo: "voz.muestras", estado: { in: ["pendiente", "corriendo"] } } });
    if (enCurso) return json({ trabajo: enCurso.id });
    const t = await encolar(null, "voz.muestras", { idioma });
    return json({ trabajo: t.id }, 201);
  });
}

/** Avance de las muestras. */
export async function GET(req: Request) {
  return manejar(async () => {
    const t = await db.trabajo.findUnique({ where: { id: new URL(req.url).searchParams.get("trabajo") ?? "" } });
    if (!t || t.tipo !== "voz.muestras") throw new Error("No existe ese trabajo de muestras");
    return json({ estado: t.estado, etapa: t.etapa, error: t.error });
  });
}
