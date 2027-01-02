/**
 * Los repos de la persona: una sola lista para todo Geeper. ShadyAI los cambia; Anuncios, Publicar, la agenda
 * y la consola los usan como sus productos (src/servicios/productos.ts). Sólo servidor: lee el disco.
 *
 * Lo que la persona cambió a mano queda en ~/.config/geeper/shady.json ({"repos": {"nombre": "ruta"},
 * "quitados": ["nombre"]}); los demás se encuentran solos en las carpetas de trabajo de siempre.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { NombreRepo } from "@/lib/nombre-repo";
import { correr } from "@/lib/proceso";
import { dirConfig } from "./redes/config";

export interface ConfigRepos { repos?: Record<string, string>; quitados?: string[] }

const rutaConfigRepos = () => path.join(dirConfig(), "shady.json");

export function leerConfigRepos(): ConfigRepos {
  try {
    return JSON.parse(readFileSync(rutaConfigRepos(), "utf8")) as ConfigRepos;
  } catch {
    return {};
  }
}

export function guardarConfigRepos(c: ConfigRepos) {
  mkdirSync(dirConfig(), { recursive: true });
  writeFileSync(rutaConfigRepos(), `${JSON.stringify(c, null, 2)}\n`);
}

export const esRepo = (r: string) => existsSync(path.join(r, ".git"));

/** «Mi Repo_2» → «mi-repo-2», como lo pide NombreRepo. */
export const nombreDeCarpeta = (r: string) => path.basename(r).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^[^a-z]+|-+$/g, "").slice(0, 41);

/** Los repos de git en las carpetas de trabajo de siempre (un nivel): los productos y ~/dev. */
export function encontrados(conExternos: boolean): Record<string, string> {
  const dev = path.join(os.homedir(), "dev");
  const carpetas = [path.join(dev, "dimerso", "products"), path.join(dev, "dimerso"), dev, ...(conExternos ? [path.join(dev, "externos")] : [])];
  const out: Record<string, string> = {};
  for (const c of carpetas) {
    let hijos: string[] = [];
    try { hijos = readdirSync(c); } catch { continue; }
    for (const h of hijos) {
      const r = path.join(c, h);
      const n = nombreDeCarpeta(r);
      if (!h.startsWith(".") && NombreRepo.safeParse(n).success && !(n in out) && esRepo(r)) out[n] = r;
    }
  }
  return out;
}

/**
 * Los repos en uso: los encontrados y los que la persona sumó, menos los que quitó. `propios` son los que
 * siempre van (ShadyAI suma el de Geeper); los que la persona sume a mano pisan a los encontrados.
 */
export function reposDelUsuario(c = leerConfigRepos(), propios: Record<string, string> = {}): Record<string, string> {
  const base: Record<string, string> = { ...encontrados(false), ...propios, ...(c.repos ?? {}) };
  for (const q of c.quitados ?? []) delete base[q];
  return Object.fromEntries(Object.entries(base).filter(([, r]) => esRepo(r)));
}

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

/**
 * Los repos que la persona tiene en uso, los mismos que ShadyAI muestra como activos: los que sumó a mano y
 * los encontrados cuyo GitHub es suyo. Geeper sólo entra si lo sumó a mano (su repo no es un producto).
 */
export async function reposActivos(c = leerConfigRepos()): Promise<Record<string, string>> {
  const disponibles = reposDelUsuario(c);
  const propios = await conReposPropios(disponibles, c.repos ?? {});
  return Object.fromEntries(Object.entries(disponibles).filter(([n, r]) => propios[n] === r));
}
