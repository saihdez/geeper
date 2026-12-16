import { avisoDeTrabajo, esMasNueva, type Aviso } from "@/lib/avisos";
import { catalogoLauncher } from "@/lib/catalogo-launcher";
import { TIPOS } from "@/lib/cola";
import { APPS_CRAFT, repoDe, versionWeb } from "@/lib/craft-web";
import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Cuánto atrás se miran los trabajos terminados. */
const VENTANA_MS = 48 * 60 * 60_000;
const nombreDe = (tipo: string) => (TIPOS as Record<string, { nombre: string }>)[tipo]?.nombre ?? "Trabajo de Geeper";

/** Los avisos de la campana (lib/avisos.ts): trabajos recientes y apps con versión nueva. */
export async function GET() {
  return manejar(async () => {
    const [terminados, enCurso, catalogo] = await Promise.all([
      db.trabajo.findMany({
        where: { estado: { in: ["hecho", "fallido", "interrumpido"] }, terminado: { gte: new Date(Date.now() - VENTANA_MS) } },
        orderBy: { terminado: "desc" },
        take: 15,
        select: { id: true, tipo: true, estado: true, error: true, terminado: true, proyecto: { select: { id: true, nombre: true } } },
      }),
      db.trabajo.count({ where: { estado: { in: ["pendiente", "corriendo"] } } }),
      catalogoLauncher(),
    ]);
    const avisos: Aviso[] = [];
    if (enCurso > 0) avisos.push({ id: `curso:${enCurso}`, tipo: "curso", texto: enCurso === 1 ? "Hay 1 trabajo en marcha." : `Hay ${enCurso} trabajos en marcha.`, fecha: null, enlace: "/trabajos" });
    const apps = await Promise.all(APPS_CRAFT.filter((a) => !a.soloEscritorio).map(async (a) => {
      const instalada = await versionWeb(a.app);
      const c = catalogo?.apps.find((x) => x.id === a.app && x.repo.toLowerCase() === repoDe(a).toLowerCase());
      return instalada && c?.version && c.web && /^\d+\.\d+\.\d+$/.test(instalada) && esMasNueva(c.version, instalada)
        ? { id: `nueva:${a.app}@${c.version}`, tipo: "nueva" as const, texto: `Hay una versión nueva de ${a.nombre.replace(/Craft$/, "")}: la ${c.version}.`, fecha: c.fecha, enlace: "/media" }
        : null;
    }));
    avisos.push(...apps.filter((a) => a !== null));
    avisos.push(...terminados.map((t) => avisoDeTrabajo({ ...t, nombre: nombreDe(t.tipo) })).filter((a) => a !== null));
    return json(avisos);
  });
}
