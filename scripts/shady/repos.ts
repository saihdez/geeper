import { constants } from "node:fs";
import { access } from "node:fs/promises";
import path from "node:path";
import { correr } from "../../src/lib/proceso";

// Descubrir una carpeta en ~/dev no supone permiso para cambiarla.
export function elegidoParaMapas(nombre: string, ruta: string, configurados: Record<string, string>, geeper?: string) {
  return (nombre === "geeper" && ruta === geeper) || configurados[nombre] === ruta;
}

/** Comprobaciones locales de solo lectura. Git puede tener identidades distintas en cada copia. */
export async function impedimentoGit(cwd: string): Promise<string | null> {
  const consultar = (args: string[]) => correr("git", args, { cwd, permitirFallo: true, timeout: 5000, signal: null });
  try {
    for (const id of ["GIT_AUTHOR_IDENT", "GIT_COMMITTER_IDENT"]) {
      const r = await consultar(["-c", "user.useConfigOnly=true", "var", id]);
      if (r.codigo !== 0) return "Comprueba el nombre y el correo de Git en este repo antes de guardar cambios.";
    }
    const r = await consultar(["rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir", "--verify", "HEAD^{commit}"]);
    if (r.codigo !== 0) return "El repo necesita al menos un cambio guardado en Git.";
    const [git, comun] = r.stdout.trim().split("\n");
    if (!git || !comun) return "No pude localizar las carpetas de Git.";
    for (const dir of new Set([cwd, git, comun, path.join(comun, "objects"), path.join(comun, "refs")])) {
      await access(dir, constants.W_OK | constants.X_OK);
    }
    return null;
  } catch {
    return "Comprueba que puedes escribir en el repo y en sus carpetas de Git.";
  }
}

export async function reposParaMapas(activos: Record<string, string>, configurados: Record<string, string>, geeper?: string) {
  const elegidos = Object.entries(activos).filter(([n, r]) => elegidoParaMapas(n, r, configurados, geeper));
  const problemas = await Promise.all(elegidos.map(([, r]) => impedimentoGit(r)));
  return Object.fromEntries(elegidos.filter((_, i) => !problemas[i]));
}
