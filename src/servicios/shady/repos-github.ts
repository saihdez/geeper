/**
 * Los repos que sigue el tablero de mejoras: los mismos que ShadyAI tiene activos («Tus repos») y están en GitHub.
 * Sólo servidor: lee el disco y git, sin red.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { correr } from "@/lib/proceso";
import { nombreBonito } from "@/lib/productos";
import { fichaDelRepo } from "../productos";
import { conReposPropios, destinoGithub, elegidoParaMapas, leerConfigRepos, reposDelUsuario } from "../repos-usuario";
import type { RepoSeguido } from "./github";

/** La carpeta de Geeper, si corre desde su código: la app instalada no es un repo. */
function carpetaGeeper() {
  const raiz = process.cwd();
  return process.env.GEEPER_ESCRITORIO !== "1" && existsSync(path.join(raiz, ".git")) ? raiz : undefined;
}

/** Varias copias de un mismo repo cuentan una vez: queda la que se llama como él o, si no hay, la primera. */
export function sinCopias(lista: RepoSeguido[]): RepoSeguido[] {
  const unicos = new Map<string, RepoSeguido>();
  for (const r of lista) {
    const clave = r.repo.toLowerCase();
    if (!unicos.has(clave) || r.producto === clave.split("/")[1]) unicos.set(clave, r);
  }
  return [...unicos.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

export async function reposSeguidos(): Promise<RepoSeguido[]> {
  const c = leerConfigRepos();
  const geeper = carpetaGeeper();
  const disponibles = reposDelUsuario(c, geeper ? { geeper } : {});
  const elegidos = await conReposPropios(disponibles, c.repos ?? {}, geeper);
  const activos = Object.entries(disponibles).filter(([n, r]) => elegidoParaMapas(n, r, elegidos, geeper));
  const lista = await Promise.all(activos.map(async ([producto, ruta]) => {
    const r = await correr("git", ["remote", "get-url", "--push", "origin"], { cwd: ruta, permitirFallo: true, timeout: 5000, signal: null }).catch(() => null);
    const repo = r?.codigo === 0 ? destinoGithub(r.stdout.trim()) : undefined;
    if (!repo) return null;
    const ficha = await fichaDelRepo(producto, ruta).catch(() => null);
    return { producto, repo, nombre: ficha?.nombre ?? nombreBonito(producto) };
  }));
  return sinCopias(lista.filter((r): r is RepoSeguido => !!r));
}
