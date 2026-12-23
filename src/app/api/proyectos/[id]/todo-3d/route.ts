import { leerEstiloGeneracion } from "@/servicios/animar-escenas";
import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import { minutosTodo3d, pendientes3d } from "@/servicios/director3d";
import { json, manejar } from "@/lib/http";
import { versionDeProyecto } from "@/lib/render";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** El trabajo de «Todo en 3D» de este proyecto que sigue vivo (en cola, en curso o en pausa). */
const trabajoVivo = (proyectoId: string) =>
  db.trabajo.findFirst({
    where: { proyectoId, tipo: "escenas.animar", estado: { in: ["pendiente", "corriendo", "pausado"] } },
    orderBy: { creado: "desc" },
    select: { id: true, estado: true, etapa: true, progreso: true, usaGpu: true },
  });

/** ¿Es un video «Todo en 3D» con escenas sin hacer? Cuáles, cuánto tardarían y si ya hay un trabajo. */
export async function GET(_req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const fila = await db.proyecto.findUniqueOrThrow({ where: { id }, select: { slug: true } });
    const g = await leerEstiloGeneracion(fila.slug);
    if (g?.estilo !== "3d") return json({ es3d: false, pendientes: [], minutos: 0, trabajo: null });
    const { p } = await versionDeProyecto(id);
    const pendientes = pendientes3d(p);
    return json({ es3d: true, pendientes, minutos: minutosTodo3d(pendientes.reduce((s, x) => s + x.segundos, 0)), trabajo: await trabajoVivo(id) });
  });
}

/**
 * «Continuar el video 3D»: el director hace las escenas que faltan (salta las listas y retoma la que quedó a
 * medias desde el último cuadro) y después se vuelve a crear el video para verlo. Usa la tarjeta.
 */
export async function POST(_req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const vivo = await trabajoVivo(id);
    if (vivo) throw new Error(vivo.estado === "pausado" ? "Ya está en pausa: reanúdalo en «Trabajos de este proyecto»." : "Ya se está haciendo: míralo en «Trabajos de este proyecto».");
    const fila = await db.proyecto.findUniqueOrThrow({ where: { id }, select: { slug: true } });
    if ((await leerEstiloGeneracion(fila.slug))?.estilo !== "3d") throw new Error("Este video no se pidió «Todo en 3D».");
    const { p } = await versionDeProyecto(id);
    if (!pendientes3d(p).length) throw new Error("Todas las escenas ya están en 3D.");
    const t = await encolar(id, "escenas.animar", { cadena: ["render.entregar"] });
    return json({ trabajo: t.id }, 201);
  });
}
