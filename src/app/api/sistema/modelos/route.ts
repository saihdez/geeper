import { z } from "zod";
import { estadoBajadas, NOMBRE_GRUPO, type GrupoModelos } from "@/servicios/bajar-modelos";
import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { faltaEnInstalacion, instalacionWan2gp } from "@/lib/wan2gp";

export const dynamic = "force-dynamic";

const enCurso = () => db.trabajo.findFirst({ where: { tipo: "modelos.bajar", estado: { in: ["pendiente", "corriendo"] } }, orderBy: { creado: "desc" } });

/** Cuántos modelos de IA están bajados, por grupo, y si hay una descarga en curso. */
export async function GET() {
  return manejar(async () => {
    const i = instalacionWan2gp();
    if (faltaEnInstalacion(i)) return json({ instalado: false, grupos: [], faltan: 0, trabajo: null });
    const estado = estadoBajadas(i);
    const grupos = (Object.keys(NOMBRE_GRUPO) as GrupoModelos[]).map((g) => {
      const de = estado.filter((e) => e.grupo === g);
      return { id: g, nombre: NOMBRE_GRUPO[g], listos: de.filter((e) => e.listo).length, total: de.length, faltan: de.filter((e) => !e.listo).map((e) => e.nombre) };
    }).filter((g) => g.total > 0);
    const t = await enCurso();
    const ultimo = t ?? (await db.trabajo.findFirst({ where: { tipo: "modelos.bajar" }, orderBy: { creado: "desc" } }));
    return json({
      instalado: true,
      grupos,
      faltan: estado.filter((e) => !e.listo).length,
      trabajo: ultimo ? { id: ultimo.id, estado: ultimo.estado, etapa: ultimo.etapa, error: ultimo.error } : null,
    });
  });
}

/** Encola la descarga de lo que falta (o de `ids`). Si ya hay una en curso, devuelve esa. */
export async function POST(req: Request) {
  return manejar(async () => {
    const { ids } = z.object({ ids: z.array(z.string().max(80)).max(100).optional() }).parse(await req.json().catch(() => ({})));
    if (faltaEnInstalacion(instalacionWan2gp())) throw new Error("Primero instala el motor de video desde Sistema.");
    const t = await enCurso();
    if (t) return json({ trabajo: t.id });
    const nuevo = await encolar(null, "modelos.bajar", ids ? { ids } : {});
    return json({ trabajo: nuevo.id }, 201);
  });
}
