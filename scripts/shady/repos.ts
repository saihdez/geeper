import { constants } from "node:fs";
import { access } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { correr } from "../../src/lib/proceso";

const origen = /^(?:https:\/\/github\.com\/|(?:ssh:\/\/)?git@github\.com[:/])([\w.-]+\/[\w.-]+?)(?:\.git)?$/i;

export function destinoGithub(remoto: string) {
  return origen.exec(remoto)?.[1];
}

export function propioPorOrigen(remoto: string, usuario: string, ruta: string) {
  const cuenta = destinoGithub(remoto)?.split("/")[0]?.toLowerCase();
  if (!cuenta) return false;
  const dimerso = path.join(os.homedir(), "dev", "dimerso");
  return cuenta === usuario.toLowerCase() || (cuenta === "dimerso-global" &&
    [dimerso, path.join(dimerso, "products")].includes(path.dirname(ruta)));
}

/** Consulta local. El llamador decide qué carpetas son candidatas para cada lista. */
export async function conReposPropios(activos: Record<string, string>, manuales: Record<string, string>, geeper?: string) {
  const candidatos = Object.entries(activos).filter(([n, r]) => !elegidoParaMapas(n, r, manuales, geeper));
  if (!candidatos.length) return manuales;
  const consultar = async (cmd: string, args: string[], cwd: string) => {
    const r = await correr(cmd, args, { cwd, permitirFallo: true, timeout: 5000, signal: null }).catch(() => null);
    return r?.codigo === 0 ? r.stdout.trim() : "";
  };
  const usuario = await consultar("gh", ["config", "get", "user", "-h", "github.com"], os.homedir());
  const propios = await Promise.all(candidatos.map(async ([, ruta]) => {
    const remoto = await consultar("git", ["remote", "get-url", "--push", "--all", "origin"], ruta);
    return propioPorOrigen(remoto, usuario, ruta);
  }));
  return { ...Object.fromEntries(candidatos.filter((_, i) => propios[i])), ...manuales };
}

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
