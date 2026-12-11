/**
 * La foto semanal de las cifras, en `<datos>/reportes/<lunes>.json`: la base sólo guarda la última de
 * cada video, así que para comparar semanas hay que apartarlas. La toma el worker. Sólo servidor.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { escribirAtomico } from "./archivos";
import { videosPublicados } from "./estadisticas/vista";
import { compararFotos, Foto, type Reporte } from "./reporte";
import { dirDatos } from "./rutas";
import { fechaLocal } from "./semana";

const carpeta = () => path.join(dirDatos(), "reportes");

/** AAAA-MM-DD del lunes de la semana de `d`, en hora local. */
export function lunesDe(d: Date): string {
  return fechaLocal(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)));
}

/** Toma la foto la primera vez que corre en la semana. Sin videos publicados no hay nada que apartar. */
export async function guardarFotoSiToca(ahora = new Date(), leer = videosPublicados): Promise<boolean> {
  const destino = path.join(carpeta(), `${lunesDe(ahora)}.json`);
  if (await fs.access(destino).then(() => true, () => false)) return false;
  const videos = await leer(ahora);
  if (!videos.length) return false;
  const foto: Foto = {
    tomada: ahora.toISOString(),
    videos: videos.map((v) => ({ id: v.id, titulo: v.titulo, publicada: v.publicada, vistas: v.estadisticas?.vistas ?? null })),
  };
  await escribirAtomico(destino, JSON.stringify(foto));
  return true;
}

/** Compara las dos fotos más nuevas que se puedan leer; null mientras haya una sola. */
export async function leerReporte(): Promise<Reporte | null> {
  const nombres = (await fs.readdir(carpeta()).catch(() => [])).filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort().reverse();
  const fotos: Foto[] = [];
  for (const n of nombres) {
    try {
      fotos.push(Foto.parse(JSON.parse(await fs.readFile(path.join(carpeta(), n), "utf8"))));
    } catch {
      continue; // Una foto dañada se salta: se compara con la anterior.
    }
    if (fotos.length === 2) return compararFotos(fotos[1]!, fotos[0]!);
  }
  return null;
}
