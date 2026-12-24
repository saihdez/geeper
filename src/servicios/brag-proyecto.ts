/**
 * El video de «Brag: desde una carpeta» ya está terminado: aquí se guarda como un proyecto más de «Mis videos»
 * (para verlo, descargarlo, abrirlo en el editor y publicarlo) sin volver a renderizarlo.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { crearCarpetas, describirAsset, guardarProyecto, registrarAssetsEnDb } from "@/lib/almacen";
import { db } from "@/lib/db";
import { identidadesEliminadas } from "@/lib/eliminar-identidad";
import { SCHEMA_VERSION, validarProyecto, type Escena, type Proyecto } from "@/lib/esquema";
import { metricas } from "@/lib/formatos";
import { probar } from "@/lib/media";
import { obtenerPlantilla } from "@/lib/plantillas";
import { dirProyecto, FFMPEG } from "@/lib/rutas";
import { slugDe } from "./servicios";

const FORMATO_DE = { vertical: "9:16", horizontal: "16:9", cuadrado: "1:1" } as const;

function ffmpeg(args: string[]): void {
  const r = spawnSync(FFMPEG, ["-v", "error", "-y", ...args], { stdio: ["ignore", "ignore", "pipe"], encoding: "utf8", windowsHide: true });
  if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr.slice(-300)}`);
}

export async function guardarEnMisVideos(o: { salida: string; carpeta: string; forma: keyof typeof FORMATO_DE; pedido: string; texto: string | null }): Promise<{ id: string; slug: string }> {
  const formato = FORMATO_DE[o.forma];
  const perfil = metricas(formato).perfil;
  const plantilla = await db.plantilla.findFirst({ where: { slug: { notIn: await identidadesEliminadas() } }, orderBy: { slug: "asc" } });
  if (!plantilla) throw new Error("No hay plantillas.");
  const { datos } = await obtenerPlantilla(plantilla.slug);
  const nombre = `Brag: ${o.carpeta}`.slice(0, 120);
  let slug = slugDe(nombre);
  while (await db.proyecto.findUnique({ where: { slug } })) slug = `${slug.slice(0, 40)}-${Math.random().toString(36).slice(2, 6)}`;
  await crearCarpetas(slug);
  const dir = dirProyecto(slug);
  const mp4 = path.join(o.salida, "brag.mp4");
  try {
    const p = await db.proyecto.create({ data: { slug, nombre, tema: o.pedido || o.carpeta, formato, plantilla: plantilla.slug, estado: "ensamblado" } });
    fs.mkdirSync(path.join(dir, "assets"), { recursive: true });
    fs.mkdirSync(path.join(dir, "renders"), { recursive: true });
    // Imagen y sonido aparte, sin volver a codificar la imagen: así el editor los trata como cualquier clip.
    ffmpeg(["-i", mp4, "-map", "0:v:0", "-c:v", "copy", "-an", path.join(dir, "assets", "brag-imagen.mp4")]);
    ffmpeg(["-i", mp4, "-map", "0:a:0", "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le", path.join(dir, "assets", "brag-sonido.wav")]);
    const licencia = "propia: video hecho con Brag a partir de una carpeta de quien creó el proyecto";
    const aVisual = await describirAsset(dir, "assets/brag-imagen.mp4", { id: "brag-imagen", tipo: "video", source: "archivo", licencia, regenerar: { origen: "brag", carpeta: o.carpeta } });
    const aSonido = await describirAsset(dir, "assets/brag-sonido.wav", { id: "brag-sonido", tipo: "audio", source: "archivo", licencia, regenerar: { origen: "brag", carpeta: o.carpeta } });
    const total = aVisual.duracion ?? (await probar(mp4)).duracion;
    const rango = { inicio: 0, duracion: total };
    const escena: Escena = { id: "e01", texto: (o.texto ?? o.pedido ?? nombre).replace(/\s+/g, " ").trim().slice(0, 300), palabras: [], correcciones: [], recortes: [] };
    const proyecto: Proyecto = validarProyecto({
      schemaVersion: SCHEMA_VERSION,
      id: p.id,
      nombre,
      tema: p.tema,
      formato,
      plantilla: plantilla.slug,
      fps: 30,
      voz: { ...datos.voz, acento: "latino" },
      guion: { texto: escena.texto },
      mostrar: datos.mostrar,
      assets: { [aVisual.id]: aVisual, [aSonido.id]: aSonido },
      pistas: [
        { id: "visual", tipo: "video", clips: [{ id: "vis-e01", asset: aVisual.id, escena: "e01", rango: { ...rango }, sincro: "voz" as const }] },
        { id: "voz", tipo: "audio", clips: [{ id: "voz-e01", asset: aSonido.id, escena: "e01", rango: { ...rango } }] },
      ],
      textos: [],
      escenas: { e01: escena },
      marcadores: [],
    });
    const version = await guardarProyecto(p.id, proyecto, "Video hecho con Brag");
    await registrarAssetsEnDb(p.id, proyecto);
    const ruta = path.join("renders", `v${version}-${perfil}.mp4`);
    fs.copyFileSync(mp4, path.join(dir, ruta));
    await db.render.create({ data: { proyectoId: p.id, versionNumero: version, perfil, ruta, estado: "renderizado", duracion: total, segundos: 0 } });
    return { id: p.id, slug };
  } catch (e) {
    // Sin dejar un proyecto a medias en «Mis videos».
    await db.proyecto.deleteMany({ where: { slug } });
    fs.rmSync(dir, { recursive: true, force: true });
    throw e;
  }
}
