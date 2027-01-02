import { constants } from "node:fs";
import { access } from "node:fs/promises";
import path from "node:path";
import { correr } from "../../src/lib/proceso";
import { elegidoParaMapas } from "../../src/servicios/repos-usuario";

// Qué repo es de la persona vive en src/servicios/repos-usuario.ts: lo comparten ShadyAI y los productos.
export { conReposPropios, destinoGithub, elegidoParaMapas, propioPorOrigen } from "../../src/servicios/repos-usuario";

/** Comprobaciones locales de solo lectura. Git puede tener identidades distintas en cada copia. */
export async function impedimentoGit(cwd: string): Promise<string | null> {
  const consultar = (args: string[]) => correr("git", args, { cwd, permitirFallo: true, timeout: 5000, signal: null });
  try {
    for (const id of ["GIT_AUTHOR_IDENT", "GIT_COMMITTER_IDENT"]) {
      const r = await consultar(["-c", "user.useConfigOnly=true", "var", id]);
      if (r.codigo !== 0) return "Comprueba el nombre y el correo de Git en este repo antes de guardar cambios.";
    }
    const r = await consultar(["rev-parse", "--path-format=absolute", "--git-dir", "--git-common-dir", "--abbrev-ref", "HEAD"]);
    if (r.codigo !== 0) return "El repo necesita al menos un cambio guardado en Git.";
    const [git, comun, rama] = r.stdout.trim().split("\n");
    if (!rama || rama === "HEAD") return "El repo no tiene una rama activa. No se puede integrar en una versión fija.";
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

/** Una tarea antigua puede apuntar a otra carpeta bajo el mismo nombre. */
export async function impedimentoTarea(raiz: string, t: { worktree: string; rama: string; ramaBase: string }) {
  const consultar = (cwd: string) => correr("git", ["rev-parse", "--path-format=absolute", "--git-common-dir", "--abbrev-ref", "HEAD"], { cwd, permitirFallo: true, timeout: 5000, signal: null });
  try {
    const [destino, copia] = await Promise.all([consultar(raiz), consultar(t.worktree)]);
    const [comun, rama] = destino.stdout.trim().split("\n");
    const [origen, trabajo] = copia.stdout.trim().split("\n");
    if (destino.codigo || copia.codigo || !comun || comun !== origen || trabajo !== t.rama) {
      return "La copia de la tarea no corresponde al repo y la rama de trabajo originales.";
    }
    if (rama === "HEAD" || t.ramaBase === "HEAD") return "La tarea necesita una rama de destino activa.";
    if (rama !== t.ramaBase) return `Vuelve a la rama ${t.ramaBase} para integrar esta tarea.`;
    return await impedimentoGit(t.worktree);
  } catch {
    return "No pude comprobar la copia de la tarea.";
  }
}
