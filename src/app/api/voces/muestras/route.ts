import { existsSync } from "node:fs";
import { z } from "zod";
import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import { enIdioma, json, manejar } from "@/lib/http";
import { etapaSimple } from "@/lib/textos";
import { relativaADatos } from "@/lib/voces";
import { idiomaDeZonos, leerVozEstudio, rutaMuestraEstudio, VOCES_ZONOS } from "@/lib/voces-estudio";
import { faltaEnInstalacion, instalacionWan2gp } from "@/lib/wan2gp";

export const dynamic = "force-dynamic";

/** La muestra de una voz, si ya está hecha. */
const hecha = (voz: string, idioma: string) => {
  const ruta = rutaMuestraEstudio(voz, idioma);
  return existsSync(ruta) ? relativaADatos(ruta) : null;
};

/**
 * Encola las muestras de las voces de estudio de un idioma (una sola carga del modelo, usa la tarjeta), o la de una
 * sola `voz` con sus ajustes. Si ésa ya estaba hecha, devuelve su `ruta` sin usar la tarjeta.
 */
export async function POST(req: Request) {
  return manejar(async () => {
    const { idioma, voz } = z.object({ voz: z.string().max(120).optional(), idioma: z.string().refine((i) => i in VOCES_ZONOS, "No hay voces de estudio en ese idioma") }).parse(await req.json());
    if (voz) {
      const v = leerVozEstudio(voz);
      if (v.motor !== "zonos3" || idiomaDeZonos(v.voz) !== idioma) throw new Error("Esa voz no se puede ajustar.");
      const ruta = hecha(voz, idioma);
      if (ruta) return json({ ruta });
    }
    if (faltaEnInstalacion(instalacionWan2gp())) throw new Error("Las voces de estudio necesitan Wan2GP: instálalo desde Sistema.");
    const enCurso = (await db.trabajo.findMany({ where: { tipo: "voz.muestras", estado: { in: ["pendiente", "corriendo"] } } })).find((x) => {
      const p = x.payload as { idioma?: string; voz?: string };
      return p.idioma === idioma && p.voz === voz;
    });
    if (enCurso) return json({ trabajo: enCurso.id });
    const t = await encolar(null, "voz.muestras", { idioma, ...(voz ? { voz } : {}) });
    return json({ trabajo: t.id }, 201);
  });
}

/** Las muestras en marcha (o en la fila), con su avance; con `trabajo`, cómo va o cómo terminó ése. */
export async function GET(req: Request) {
  return manejar(async () => {
    const id = new URL(req.url).searchParams.get("trabajo");
    if (!id) {
      const activas = await db.trabajo.findMany({ where: { tipo: "voz.muestras", estado: { in: ["pendiente", "corriendo"] } }, orderBy: { creado: "asc" } });
      return json({
        activas: await Promise.all(activas.map(async (x) => {
          const p = x.payload as { idioma: string; voz?: string };
          return { id: x.id, idioma: p.idioma, voz: p.voz ?? null, estado: x.estado, etapa: await enIdioma(etapaSimple(x.etapa, x.estado)), progreso: x.progreso };
        })),
      });
    }
    const t = await db.trabajo.findUnique({ where: { id } });
    if (!t || t.tipo !== "voz.muestras") throw new Error("No existe ese trabajo de muestras");
    const p = t.payload as { idioma: string; voz?: string };
    return json({ estado: t.estado, error: t.error, voz: p.voz ?? null, ruta: p.voz ? hecha(p.voz, p.idioma) : null });
  });
}
