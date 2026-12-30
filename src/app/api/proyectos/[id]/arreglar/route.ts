import { guardarEncima, registrarAssetsEnDb } from "@/lib/almacen";
import { aceptarFrases, frasesPorAcortar, moverCongeladas, palabrasSeguras } from "@/lib/arreglar-todo";
import { musicaQueFalta } from "@/lib/audio-libre";
import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import { aplicarEdicion, type Edicion } from "@/lib/ediciones";
import type { Proyecto } from "@/lib/esquema";
import { json, jsonError, manejar } from "@/lib/http";
import { obtenerPlantilla } from "@/lib/plantillas";
import { proponerMusica } from "@/lib/pulsos";
import { arregloDe, type Arreglo } from "@/lib/qc-explicado";
import { versionDeProyecto } from "@/lib/render";
import { dirProyecto } from "@/lib/rutas";
import { acortarSubtitulos } from "@/servicios/acortar-subtitulos";

export const dynamic = "force-dynamic";

type Regla = { id: string; ok: boolean; medido?: unknown };

/** Los cambios que corrigen una regla con lo que ya tiene el video; ninguno si no hay qué cambiar. */
async function edicionesPara(tipo: Arreglo | null, p: Proyecto, medido: unknown, dir: string): Promise<Edicion[]> {
  if (tipo === "imagen") return moverCongeladas(p, medido);
  if (tipo === "palabras") return palabrasSeguras(p);
  if (tipo === "musica") {
    const m = await proponerMusica(p, dir);
    return m?.despues && m.antes && m.despues.enPulso > m.antes.enPulso ? [m.edicion] : [];
  }
  if (tipo === "subtitulos") {
    const frases = frasesPorAcortar(p);
    // Sin la IA (apagada u ocupada) se arregla lo demás y los subtítulos quedan para la persona.
    return frases.length ? aceptarFrases(frases, await acortarSubtitulos(frases, p.voz.idioma).catch(() => [])) : [];
  }
  return [];
}

function ponerMusicaNueva(actual: Proyecto, conMusica: Proyecto | null): void {
  const musica = conMusica?.assets.musica;
  if (!conMusica || !musica) return;
  actual.assets.musica = musica;
  actual.pistas = [...actual.pistas.filter((x) => x.id !== "musica"), ...conMusica.pistas.filter((x) => x.id === "musica")];
}

/**
 * «Arreglar todo» de la revisión: corrige lo que se puede corregir solo (arreglar-todo.ts) en una sola versión,
 * que se deshace de una vez, y vuelve a crear el video para revisarlo. `quedan`: lo que decide la persona.
 */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const fila = await db.proyecto.findUniqueOrThrow({ where: { id }, include: { renders: { orderBy: { creado: "desc" }, take: 1 } } });
    const activo = await db.trabajo.findFirst({ where: { proyectoId: id, estado: { in: ["pendiente", "corriendo"] } } });
    if (activo) return await jsonError("Espera a que termine lo que Geeper está haciendo en este video y vuelve a pulsarlo.", 409);
    const reglas = ((fila.renders[0]?.informeQc as { reglas?: Regla[] } | null)?.reglas ?? []).filter((r) => !r.ok);
    const { numero, p } = await versionDeProyecto(id);

    const ediciones: Edicion[] = [];
    const hecho: Arreglo[] = [];
    const quedan: string[] = [];
    let conMusica: Proyecto | null = null;
    for (const r of reglas) {
      const tipo = arregloDe(r.id);
      const eds = await edicionesPara(tipo, p, r.medido, dirProyecto(fila.slug));
      if (tipo === "musica-nueva") conMusica = await musicaQueFalta(dirProyecto(fila.slug), p, (await obtenerPlantilla(p.plantilla)).datos.musica.carpeta);
      ediciones.push(...eds);
      // Sin nada congelado, la imagen se vuelve a medir contra su material; si ya se midió así, la decide la persona.
      if (tipo === "tecnico" || (tipo && eds.length) || (tipo === "musica-nueva" && conMusica)) hecho.push(tipo);
      else if (tipo === "imagen" && (r.medido as { delMaterial?: number } | undefined)?.delMaterial === undefined) hecho.push("revision");
      else quedan.push(r.id);
    }
    if (!hecho.length) return json({ hecho, quedan });

    let version = numero;
    if (ediciones.length || conMusica) {
      version = await guardarEncima(id, "Arreglado con «Arreglar todo»", (actual, v) => {
        if (v !== numero) throw new Error("El video cambió mientras lo arreglaba. Vuelve a pulsar «Arreglar todo».");
        ponerMusicaNueva(actual, conMusica);
        return ediciones.reduce(aplicarEdicion, actual);
      });
      if (conMusica) await registrarAssetsEnDb(id, conMusica);
    }
    await encolar(id, "render.entregar", { version });
    return json({ hecho, quedan });
  });
}
