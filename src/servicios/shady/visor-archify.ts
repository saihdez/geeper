import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/** El enlace global de la skill: Claude Code la encuentra ahí y el CLI de Archify está adentro. */
export const cliArchify = () => process.env.ARCHIFY_CLI ?? path.join(os.homedir(), ".claude", "skills", "archify", "bin", "archify.mjs");

/** Las piezas del visor 3D salen del Archify instalado: siempre van a la par de los mapas que él mismo hace. */
const PIEZAS: Record<string, { ruta: string; tipo: string }> = {
  "atlas3d.js": { ruta: "client/atlas3d.js", tipo: "text/javascript; charset=utf-8" },
  "atlas3d.css": { ruta: "client/atlas3d.css", tipo: "text/css; charset=utf-8" },
  "three.min.js": { ruta: "vendor/three.min.js", tipo: "text/javascript; charset=utf-8" },
};

export const esPiezaVisor = (nombre: string) => Object.hasOwn(PIEZAS, nombre);

/** Dónde está una pieza del visor en este equipo; null si no es una pieza o Archify no está aquí. */
export function piezaVisor(nombre: string): { archivo: string; tipo: string } | null {
  if (!esPiezaVisor(nombre)) return null;
  const { ruta, tipo } = PIEZAS[nombre]!;
  const archivo = path.join(/* turbopackIgnore: true */ path.dirname(cliArchify()), "..", "modules", "code-analysis", "overlay", ruta);
  return existsSync(archivo) ? { archivo, tipo } : null;
}
