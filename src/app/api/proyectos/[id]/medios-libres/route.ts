import { z } from "zod";
import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { ES_BUSQUEDA, ES_ID_LIBRE } from "@/lib/medios-libres";
import { versionDeProyecto } from "@/lib/render";
import { dirProyecto } from "@/lib/rutas";
import { escenasParaFotos, medioDe, ponerFoto, ponerSonido } from "@/servicios/medios-libres";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

async function abrir(id: string) {
  const fila = await db.proyecto.findUniqueOrThrow({ where: { id } });
  if (fila.versionActual < 1) throw new Error("El video todavía no está armado.");
  return { id, dir: dirProyecto(fila.slug), p: (await versionDeProyecto(id)).p };
}

/** Cuántas escenas hechas con IA se pueden cambiar por fotos reales, y cómo va ese trabajo. */
export async function GET(_req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const { p } = await abrir(id);
    const t = await db.trabajo.findFirst({
      where: { proyectoId: id, tipo: "fotos.libres", OR: [{ estado: { in: ["pendiente", "corriendo"] } }, { creado: { gt: new Date(Date.now() - 30 * 60_000) } }] },
      orderBy: { creado: "desc" }, select: { id: true, estado: true, etapa: true, progreso: true, error: true, resultado: true },
    });
    const r = z.object({ puestas: z.number(), sin: z.array(z.number()) }).safeParse(t?.resultado);
    return json({
      escenas: escenasParaFotos(p).length,
      trabajo: t && { id: t.id, estado: t.estado, etapa: t.etapa, progreso: t.progreso, error: t.estado === "fallido" ? (t.error ?? "").split("\n")[0]!.slice(0, 300) : null, hecho: r.success ? r.data : null },
    });
  });
}

const Elegido = { busqueda: z.string().regex(ES_BUSQUEDA), medio: z.string().regex(ES_ID_LIBRE) };
const Pedido = z.union([
  z.object({ todas: z.literal(true) }),
  z.object({ ...Elegido, escena: z.string().min(1) }),
  z.object({ ...Elegido, musica: z.literal(true) }),
  z.object({ ...Elegido, inicio: z.number().min(0) }),
]);

/** Pone una foto en una escena, un sonido, o cambia todas las escenas hechas con IA (en la fila, sin tarjeta). */
export async function POST(req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const d = Pedido.parse(await req.json());
    const v = await abrir(id);
    if ("todas" in d) {
      if (!escenasParaFotos(v.p).length) throw new Error("Este video no tiene escenas hechas con IA para cambiar.");
      const ya = await db.trabajo.findFirst({ where: { proyectoId: id, tipo: "fotos.libres", estado: { in: ["pendiente", "corriendo"] } }, select: { id: true } });
      return json({ trabajo: (ya ?? (await encolar(id, "fotos.libres", { cadena: [] }))).id }, 202);
    }
    const m = await medioDe(d.busqueda, d.medio);
    const version = "escena" in d ? await ponerFoto(v, d.escena, m, (l) => console.log(`[foto libre] ${l}`)) : await ponerSonido(v, m, "musica" in d ? { musica: true } : { inicio: d.inicio });
    return json({ version, credito: m.licencia === "by" }, 201);
  });
}
