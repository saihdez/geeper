/** «Tu grabación, editada sola»: el trabajo que importa la grabación entera y guarda encima la edición automática. */
import path from "node:path";
import { guardarProyecto, registrarAssetsEnDb } from "@/lib/almacen";
import { ponerSonidosSolos } from "@/lib/sonidos-auto";
import { detectarSilencios } from "@/lib/confianza";
import { db } from "@/lib/db";
import { dirigir, partesQueSobran, type HechoDirector } from "@/lib/director";
import type { Proyecto } from "@/lib/esquema";
import { traerFuente } from "@/lib/fuentes";
import { MAX_MINUTOS, type PedidoGrabacion } from "@/lib/grabacion-pedido";
import { importarClip } from "@/lib/importador-clip";
import { probar } from "@/lib/media";
import { dbPorSegundo } from "@/lib/momentos";
import type { Contexto } from "@/lib/pasos";
import { obtenerPlantilla } from "@/lib/plantillas";
import { correr } from "@/lib/proceso";
import { versionDeProyecto } from "@/lib/render";
import { leerCortes, medir, RITMOS, ritmoDe, type Parte, type Ritmo } from "@/lib/ritmo-grabacion";
import { FFMPEG, FFPROBE } from "@/lib/rutas";

type Herramientas = Contexto & { etapa: (e: string, progreso: number) => Promise<void>; signal?: AbortSignal };

/** Lo que se mira del video de ejemplo: el ritmo se nota en el primer minuto y medio. */
const MINUTOS_EJEMPLO = 1.5;

async function ritmoDeEjemplo(enlace: string, h: Herramientas): Promise<Ritmo> {
  const { video } = await traerFuente(enlace, { maxMinutos: MINUTOS_EJEMPLO, log: h.log, signal: h.signal });
  const segundos = Math.min((await probar(video)).duracion, MINUTOS_EJEMPLO * 60);
  const [cortes, silencios] = await Promise.all([
    correr(FFMPEG, ["-hide_banner", "-nostdin", "-t", String(segundos), "-i", video, "-an", "-vf", "scale=320:-2,select='gt(scene,0.3)',showinfo", "-f", "null", "-"], { signal: h.signal }),
    detectarSilencios(video),
  ]);
  const medida = medir(leerCortes(cortes.stderr), silencios.filter((s) => s.inicio < segundos).length, segundos);
  const ritmo = ritmoDe(medida);
  h.log(`Video de ejemplo: ${medida.cortes} cortes, tomas de ${medida.toma.toFixed(1)} s, ${medida.pausas.toFixed(0)} pausas por minuto → ritmo ${ritmo}`);
  return ritmo;
}

/** ¿Se ve más ancho que alto? Los teléfonos guardan acostado y anotan el giro aparte. */
async function esHorizontal(video: string): Promise<boolean> {
  const giro = await correr(FFPROBE, ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream_side_data=rotation", "-of", "default=nw=1:nk=1", video]);
  const m = await probar(video);
  const girado = Math.abs(Number.parseInt(giro.stdout, 10) || 0) % 180 === 90;
  return girado ? (m.alto ?? 0) > (m.ancho ?? 0) : (m.ancho ?? 0) > (m.alto ?? 0);
}

export async function editarGrabacion(
  h: Herramientas,
  proyecto: { id: string; slug: string; nombre: string; tema: string },
  archivo: string,
  o: PedidoGrabacion,
): Promise<HechoDirector & { version: number }> {
  await h.etapa("Mirando tu grabación", 0.05);
  const fuente = await traerFuente(archivo);
  const media = await probar(fuente.video);
  if (!media.audio) throw new Error("Esta grabación no tiene sonido. Aquí hace falta que se oiga tu voz.");
  if (media.duracion > MAX_MINUTOS * 60) throw new Error(`Tu grabación dura más de ${MAX_MINUTOS} minutos. Súbela en «Clips», que elige las mejores partes.`);

  let sinEjemplo = false;
  const ritmo = !o.ejemplo ? o.ritmo : await ritmoDeEjemplo(o.ejemplo, h).catch((e: unknown) => {
    h.signal?.throwIfAborted();
    h.log(`No pude ver el video de ejemplo: ${e instanceof Error ? e.message : String(e)}`);
    sinEjemplo = true;
    return o.ritmo;
  });

  await h.etapa("Escuchando lo que dices", 0.15);
  const horizontal = await esHorizontal(fuente.video);
  await importarClip(h, {
    proyectoId: proyecto.id, slug: proyecto.slug, nombre: proyecto.nombre, tema: proyecto.tema,
    formato: o.formato, plantilla: await obtenerPlantilla(o.plantilla),
    fuenteId: fuente.id, inicio: 0, fin: media.duracion,
    encuadre: horizontal === (o.formato === "16:9") ? "cubrir" : horizontal ? "cara" : "contener",
    idioma: o.idioma, gancho: o.titulo || undefined, permiso: "grabación propia", propio: true, segundosEscena: RITMOS[ritmo].escena,
  });
  const { p: entera } = await versionDeProyecto(proyecto.id);
  if (!Object.values(entera.escenas).some((e) => e.palabras.length)) throw new Error("No oí que nadie hable en esta grabación. Revisa que se grabó con el micrófono encendido.");

  await h.etapa("Quitando lo que sobra", 0.8);
  const { p: dirigido, hecho } = dirigir(entera, { ritmo, sin: o.sin, idioma: o.idioma, db: await dbPorSegundo(path.join(h.dir, "assets", "voz-tramo.wav")) });
  const { p, puestos } = o.sin.includes("sonidos") ? { p: dirigido, puestos: 0 } : await ponerSonidosSolos(h.dir, dirigido, { cambios: false, nombrados: false });
  const final: HechoDirector = { ...hecho, sonidos: puestos, ...(sinEjemplo ? { sinEjemplo } : {}) };
  h.signal?.throwIfAborted();
  const editado: Proyecto = { ...p, origen: { ...p.origen, director: final } };
  const version = await guardarProyecto(proyecto.id, editado, "Edición automática");
  await registrarAssetsEnDb(proyecto.id, editado);
  return { ...final, version };
}

/** Lo que conviene traer apagado, por lo que se quitó en las últimas grabaciones. */
export async function partesAprendidas(): Promise<Parte[]> {
  const ultimos = await db.trabajo.findMany({
    where: { tipo: "grabacion.editar", estado: "hecho", proyecto: { estado: { not: "papelera" } } },
    orderBy: { creado: "desc" }, take: 3, select: { proyectoId: true },
  });
  return partesQueSobran(await Promise.all(ultimos.map(async (t) => (await versionDeProyecto(t.proyectoId!)).p)));
}
