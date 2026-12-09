/** Leer y guardar «Antes de lanzar» de una campaña (sólo servidor). */
import fs from "node:fs/promises";
import path from "node:path";
import { escribirAtomico, existe } from "../../archivos";
import { dirCampana } from "../rutas-campana";
import { Prelanzamiento, VACIO } from "./esquema";

const ruta = (campanaId: string) => path.join(dirCampana(campanaId), "prelanzamiento.json");

export async function leerPrelanzamiento(campanaId: string): Promise<Prelanzamiento> {
  const r = ruta(campanaId);
  if (!(await existe(r))) return VACIO;
  try {
    const p = Prelanzamiento.safeParse(JSON.parse(await fs.readFile(r, "utf8")));
    return p.success ? p.data : VACIO;
  } catch {
    return VACIO;
  }
}

export async function guardarPrelanzamiento(campanaId: string, p: Prelanzamiento): Promise<void> {
  await escribirAtomico(ruta(campanaId), JSON.stringify(Prelanzamiento.parse(p), null, 1));
}
