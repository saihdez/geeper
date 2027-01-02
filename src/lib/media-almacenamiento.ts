/**
 * Media → Configuración → Almacenamiento: cuánto ocupa cada programa, las versiones anteriores que quedan
 * para volver atrás, las letras instaladas y el espacio libre del disco. «Borrar versiones anteriores» deja
 * sólo la que está en uso de cada programa.
 *
 * Sólo para el servidor.
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { dirLetras, fuentesInstaladas } from "./catalogo-fuentes";
import { APPS_CRAFT, versionesWeb, versionWeb } from "./craft-web";
import { dirDatos, ESTUDIO } from "./rutas";

/** Lo que pesa una carpeta (sin seguir enlaces). */
export async function pesoCarpeta(dir: string): Promise<number> {
  let total = 0;
  const pendientes = [dir];
  while (pendientes.length) {
    const d = pendientes.pop()!;
    const hijos = await fs.readdir(d, { withFileTypes: true }).catch(() => []);
    await Promise.all(hijos.map(async (h) => {
      const p = path.join(d, h.name);
      if (h.isDirectory()) pendientes.push(p);
      else if (h.isFile()) total += (await fs.stat(p).catch(() => null))?.size ?? 0;
    }));
  }
  return total;
}

export interface Almacenamiento {
  disco: { libre: number; total: number } | null;
  apps: { app: string; nombre: string; enUso: string | null; bytes: number; anteriores: { version: string; bytes: number }[] }[];
  letras: { familias: number; bytes: number };
}

let ultimo: { cuando: number; datos: Almacenamiento } | null = null;

export async function almacenamiento(forzar = false): Promise<Almacenamiento> {
  if (!forzar && ultimo && Date.now() - ultimo.cuando < 60_000) return ultimo.datos;
  // El disco de los programas; si su carpeta todavía no existe, el de los datos o el de la persona.
  let disco: Almacenamiento["disco"] = null;
  for (const d of [ESTUDIO, dirDatos(), os.homedir()]) {
    disco = await fs.statfs(d).then((s) => ({ libre: s.bavail * s.bsize, total: s.blocks * s.bsize }), () => null);
    if (disco) break;
  }
  const apps: Almacenamiento["apps"] = [];
  for (const a of APPS_CRAFT) {
    const versiones = await versionesWeb(a.app);
    if (versiones.length === 0) continue;
    const enUso = await versionWeb(a.app);
    const pesos = await Promise.all(versiones.map(async (v) => ({ version: v, bytes: await pesoCarpeta(path.join(ESTUDIO, `${a.app}-web`, v)) })));
    apps.push({
      app: a.app, nombre: a.nombre, enUso,
      bytes: pesos.reduce((s, p) => s + p.bytes, 0),
      anteriores: pesos.filter((p) => p.version !== enUso),
    });
  }
  const datos: Almacenamiento = {
    disco,
    apps: apps.sort((x, y) => y.bytes - x.bytes),
    letras: { familias: fuentesInstaladas().length, bytes: await pesoCarpeta(dirLetras()) },
  };
  ultimo = { cuando: Date.now(), datos };
  return datos;
}

/** Borra las versiones que no están en uso. Devuelve cuánto liberó. */
export async function borrarVersionesAnteriores(): Promise<number> {
  const antes = await almacenamiento(true);
  let liberado = 0;
  for (const a of antes.apps) {
    if (!a.enUso) continue; // Sin versión en uso clara, no se toca nada.
    for (const v of a.anteriores) {
      await fs.rm(path.join(ESTUDIO, `${a.app}-web`, v.version), { recursive: true, force: true });
      liberado += v.bytes;
    }
  }
  ultimo = null;
  return liberado;
}
