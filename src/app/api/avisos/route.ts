import { avisoDeTrabajo, esMasNueva, type Aviso } from "@/lib/avisos";
import { catalogoLauncher } from "@/lib/catalogo-launcher";
import { TIPOS } from "@/lib/cola";
import { APPS_CRAFT, repoDe, versionWeb } from "@/lib/craft-web";
import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { getLocale, getTranslations } from "next-intl/server";
import { traducirError } from "@/lib/frases-servidor";
import { novedadesDeTemas } from "@/servicios/conversacion";
import { empeoradas } from "@/servicios/diagnostico";
import { cambiosRecientes } from "@/servicios/referentes";
import { avisosDeVigia } from "@/lib/vigia";
import { leerVigia } from "@/lib/vigia-disco";

export const dynamic = "force-dynamic";

/** Cuánto atrás se miran los trabajos terminados. */
const VENTANA_MS = 48 * 60 * 60_000;

/** Los avisos de la campana (lib/avisos.ts): trabajos recientes y apps con versión nueva. */
export async function GET() {
  return manejar(async () => {
    const ta = await getTranslations("servidor.avisos");
    const tt = await getTranslations("trabajos");
    const tf = await getTranslations("servidor.frases");
    const enEspanol = (await getLocale()) === "es";
    /** El nombre del tipo de trabajo en el idioma de la interfaz («trabajos.tipos»); si no está, el de cola.ts. */
    const nombreDe = (tipo: string) => (!enEspanol && /^\w+\.\w+$/.test(tipo) && tt.has(`tipos.${tipo}` as never) ? tt(`tipos.${tipo}` as never) : (TIPOS as Record<string, { nombre: string }>)[tipo]?.nombre ?? ta("trabajoGenerico"));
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
    if (enCurso > 0) avisos.push({ id: `curso:${enCurso}`, tipo: "curso", texto: ta("enMarcha", { n: enCurso }), fecha: null, enlace: "/trabajos" });
    avisos.push(...avisosDeVigia(leerVigia(), Date.now(), (clave, datos) => ta(clave, datos)));
    avisos.push(...(await empeoradas()).map((d): Aviso => ({ id: `diagnostico:${d.id}`, tipo: "error", texto: ta("empeoroWeb", { n: d.n, nombre: d.nombre }), fecha: d.fecha, enlace: "/diagnostico" })));
    avisos.push(...cambiosRecientes().map((c): Aviso => ({ id: `funciona:${c.id}:${c.cuando}`, tipo: "nueva", texto: ta("cambioQueFunciona", { nombre: c.nombre }), fecha: c.cuando, enlace: "/que-funciona" })));
    avisos.push(...(await novedadesDeTemas()).map((c): Aviso => ({ id: `gente:${c.id}:${c.fecha}`, tipo: "nueva", texto: ta("temaNuevo", { n: c.n, tema: c.tema }), fecha: c.fecha, enlace: "/diagnostico?ver=hablan" })));
    const apps = await Promise.all(APPS_CRAFT.filter((a) => !a.soloEscritorio).map(async (a) => {
      const instalada = await versionWeb(a.app);
      const c = catalogo?.apps.find((x) => x.id === a.app && x.repo.toLowerCase() === repoDe(a).toLowerCase());
      return instalada && c?.version && c.web && /^\d+\.\d+\.\d+$/.test(instalada) && esMasNueva(c.version, instalada)
        ? { id: `nueva:${a.app}@${c.version}`, tipo: "nueva" as const, texto: ta("versionNueva", { app: a.nombre.replace(/Craft$/, ""), version: c.version }), fecha: c.fecha, enlace: "/media" }
        : null;
    }));
    avisos.push(...apps.filter((a) => a !== null));
    avisos.push(...terminados.map((t) => avisoDeTrabajo({ ...t, nombre: nombreDe(t.tipo), error: t.error ? traducirError(t.error, (c, v) => tf(c as never, v as never)) : t.error }, (clave, datos) => ta(clave, datos))).filter((a) => a !== null));
    return json(avisos);
  });
}
