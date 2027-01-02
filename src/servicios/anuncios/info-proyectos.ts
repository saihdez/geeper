import { leerProyecto } from "@/lib/almacen";
import type { InfoProyecto, ReglaQcV } from "@/lib/anuncios/revision";
import { db } from "@/lib/db";
import { Formato, type Proyecto } from "@/lib/esquema";
import { DatosPlantilla } from "@/lib/plantillas";

function sinteticosDe(p: Proyecto): string[] {
  const out = new Set<string>();
  for (const a of Object.values(p.assets)) {
    if (a.source === "wan") out.add("planos de video (Wan)");
    else if (a.source === "tts") out.add("voz sintética");
    else if (a.source === "mpt") out.add(a.tipo === "audio" ? "voz sintética (Kokoro)" : "imágenes (MPT)");
  }
  return [...out];
}

/** Lo que la revisión necesita de cada proyecto vinculado. Un proyecto borrado simplemente no aparece. */
export async function infoProyectos(ids: string[], cliente: Pick<typeof db, "proyecto" | "plantilla"> = db, renderId?: string | string[]): Promise<Record<string, InfoProyecto>> {
  const unicos = [...new Set(ids.filter(Boolean))];
  if (!unicos.length) return {};
  const filas = await cliente.proyecto.findMany({
    where: { estado: { not: "papelera" }, id: { in: unicos } },
    include: {
      renders: { where: renderId ? { id: Array.isArray(renderId) ? { in: renderId } : renderId } : undefined, orderBy: { creado: "desc" } },
      trabajos: { where: { estado: { in: ["pendiente", "corriendo"] } }, select: { id: true } },
    },
  });
  const slugs = [...new Set(filas.map((f) => f.plantilla))];
  const plantillas = await cliente.plantilla.findMany({ where: { slug: { in: slugs } } });
  const cta = new Map(plantillas.map((pl) => [pl.slug, DatosPlantilla.safeParse(pl.datos).data?.cta ?? ""]));
  const out: Record<string, InfoProyecto> = {};
  for (const f of filas) {
    let p: Proyecto | null = null;
    try {
      p = await leerProyecto(f.slug);
    } catch {
      p = null; // geeper.json ilegible: la revisión lo verá como «sin datos», no se adivina.
    }
    const render = f.renders.find((r) => r.versionNumero === f.versionActual) ?? null;
    const informe = render?.informeQc as { reglas?: ReglaQcV[] } | null | undefined;
    out[f.id] = {
      id: f.id,
      slug: f.slug,
      nombre: f.nombre,
      formato: Formato.catch("9:16").parse(f.formato),
      estado: f.estado,
      versionActual: f.versionActual,
      plataformas: p?.plataformas ?? [],
      comercial: p?.comercial ?? false,
      sinteticos: p ? sinteticosDe(p) : [],
      textosEnPantalla: p?.textos.map((t) => t.texto) ?? [],
      ctaPlantilla: p?.cta ?? cta.get(f.plantilla) ?? "",
      render: render ? { estado: render.estado, duracion: render.duracion, reglas: informe?.reglas ?? [] } : null,
      ocupado: f.trabajos.length > 0,
    };
  }
  return out;
}
