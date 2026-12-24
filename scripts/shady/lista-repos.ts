/** La lista de repos de ShadyAI: los que encuentra solos y los que la persona sumó o quitó. */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { dirConfig } from "../../src/servicios/redes/config";
import { NombreRepo } from "../../src/servicios/shady/texto";
import { ErrorPedido } from "./error-pedido";
import { conReposPropios, elegidoParaMapas, impedimentoGit, reposParaMapas } from "./repos";

/** Lo que la persona cambió a mano en la lista de repos: ~/.config/geeper/shady.json ({"repos": {"nombre": "ruta"}, "quitados": ["nombre"]}). */
interface ConfigRepos { repos?: Record<string, string>; quitados?: string[] }
const RUTA_CONFIG_REPOS = () => path.join(dirConfig(), "shady.json");
export function leerConfigRepos(): ConfigRepos {
  try {
    return JSON.parse(readFileSync(RUTA_CONFIG_REPOS(), "utf8")) as ConfigRepos;
  } catch {
    return {};
  }
}
function guardarConfigRepos(c: ConfigRepos) {
  mkdirSync(dirConfig(), { recursive: true });
  writeFileSync(RUTA_CONFIG_REPOS(), `${JSON.stringify(c, null, 2)}\n`);
}
const esRepo = (r: string) => existsSync(path.join(r, ".git"));
/** «Mi Repo_2» → «mi-repo-2», como lo pide NombreRepo. */
const nombreDeCarpeta = (r: string) => path.basename(r).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^[^a-z]+|-+$/g, "").slice(0, 41);

/** Los repos de git en las carpetas de trabajo de siempre (un nivel): los productos y ~/dev. */
function encontrados(conExternos: boolean): Record<string, string> {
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

export function rutaGeeper() {
  return process.env.GEEPER_ESCRITORIO === "1" ? undefined : path.resolve(__dirname, "..", "..");
}

/** Repos disponibles para consulta: Geeper, los productos y ~/dev, más los que agregues; menos los que quites. */
export function repos(c = leerConfigRepos()): Record<string, string> {
  // En la app instalada el servicio va empaquetado (sin __dirname) y la carpeta de la app no es un repo.
  const geeper = rutaGeeper();
  const propio: Record<string, string> = geeper ? { geeper } : {};
  const base: Record<string, string> = { ...encontrados(false), ...propio, ...(c.repos ?? {}) };
  for (const q of c.quitados ?? []) delete base[q];
  return Object.fromEntries(Object.entries(base).filter(([, r]) => esRepo(r)));
}

/** Los repos activos y los que se pueden sumar (también los clonados en ~/dev/externos). */
export async function listaRepos() {
  const c = leerConfigRepos();
  const disponibles = repos(c);
  const todos = { ...encontrados(true), ...disponibles };
  const geeper = rutaGeeper();
  const propios = await conReposPropios(todos, {}, geeper);
  const elegidos = { ...propios, ...c.repos };
  const activos = Object.entries(disponibles).filter(([n, r]) => elegidoParaMapas(n, r, elegidos, geeper));
  const rutasActivas = new Set(activos.map(([, ruta]) => ruta));
  const candidatos = Object.fromEntries(Object.entries(todos).filter(([, ruta]) => !rutasActivas.has(ruta)));
  const sugeridos = await reposParaMapas(candidatos, propios, geeper);
  return {
    activos: await Promise.all(activos.map(async ([nombre, ruta]) => ({
      nombre, ruta, manual: !elegidoParaMapas(nombre, ruta, propios, geeper), bloqueo: await impedimentoGit(ruta),
    }))),
    sugeridos: Object.entries(sugeridos).map(([nombre, ruta]) => ({ nombre, ruta })),
  };
}

export async function agregarRepo(d: unknown) {
  const { ruta, nombre } = (d ?? {}) as { ruta?: unknown; nombre?: unknown };
  if (typeof ruta !== "string" || !ruta.trim()) throw new ErrorPedido("Falta la carpeta del repo.");
  const casa = os.homedir();
  const r = path.resolve(ruta.trim().replace(/^~(?=$|\/)/, casa));
  if (r !== casa && !r.startsWith(`${casa}${path.sep}`)) throw new ErrorPedido("El repo tiene que estar dentro de tu carpeta personal.");
  if (!esRepo(r)) throw new ErrorPedido("Esa carpeta no es un repo de git (no tiene .git).");
  const n = typeof nombre === "string" && nombre.trim() ? nombre.trim().toLowerCase() : nombreDeCarpeta(r);
  if (!NombreRepo.safeParse(n).success) throw new ErrorPedido("El nombre va en minúsculas, con letras, números y guiones.");
  const problema = await impedimentoGit(r);
  if (problema) throw new ErrorPedido(problema);
  const c = leerConfigRepos();
  const otro = repos(c)[n];
  if (otro && otro !== r) throw new ErrorPedido(`Ya hay un repo «${n}» en ${otro}. Ponle otro nombre.`);
  guardarConfigRepos({ ...c, repos: { ...(c.repos ?? {}), [n]: r }, quitados: (c.quitados ?? []).filter((q) => q !== n) });
}

/** `tareas`: las del servicio, para no quitar un repo con cambios a medias. */
export function quitarRepo(d: unknown, tareas: Iterable<{ repo: string; estado: string }>) {
  const { nombre } = (d ?? {}) as { nombre?: unknown };
  if (typeof nombre !== "string" || !(nombre in repos())) throw new ErrorPedido("No conozco ese repo.");
  const abiertas = [...tareas].filter((t) => t.repo === nombre && (t.estado === "trabajando" || t.estado === "lista" || t.estado === "error"));
  if (abiertas.length) throw new ErrorPedido(`«${nombre}» tiene ${abiertas.length} cambio(s) sin integrar ni descartar. Termínalos antes de quitarlo.`);
  const c = leerConfigRepos();
  const propios = { ...(c.repos ?? {}) };
  delete propios[nombre];
  // Sólo sale de la lista: la carpeta no se toca.
  // Los que vienen solos (Geeper, productos, ~/dev) se anotan como quitados; los sumados a mano sólo se borran.
  const porDefecto = nombre === "geeper" || nombre in encontrados(false);
  guardarConfigRepos({ ...c, repos: propios, quitados: porDefecto ? [...new Set([...(c.quitados ?? []), nombre])] : (c.quitados ?? []) });
}
