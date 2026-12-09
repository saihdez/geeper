/** Lee y guarda el perfil en `perfil.json`, en la carpeta de datos (no toca la base). Sólo servidor. */
import fs from "node:fs";
import path from "node:path";
import { PerfilNegocio } from "./perfil";
import { dirDatos } from "./rutas";

function archivo(): string {
  return path.join(dirDatos(), "perfil.json");
}

/** null si todavía no hay perfil o el archivo no se puede leer (se vuelve a pedir, sin error). */
export function leerPerfil(): PerfilNegocio | null {
  try {
    const crudo = JSON.parse(fs.readFileSync(archivo(), "utf8")) as unknown;
    const r = PerfilNegocio.safeParse(crudo);
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

export function guardarPerfil(entrada: unknown): PerfilNegocio {
  const previo = leerPerfil();
  const perfil = PerfilNegocio.parse({ ...(previo ?? {}), ...(entrada as object) });
  fs.mkdirSync(dirDatos(), { recursive: true });
  const tmp = `${archivo()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(perfil, null, 2));
  fs.renameSync(tmp, archivo());
  return perfil;
}
