/**
 * ShadyAI → Seguridad, en el servicio de Linux. Corre `~/.local/bin/revisar-seguridad <ruta> --nombre <repo>` (sin IA,
 * sin tarjeta y sin conexión) y lee ~/.cache/revisar-seguridad/<repo>/revision.json. Las herramientas las pone al día
 * `skills-seguridad`. Una revisión a la vez; solas, una vez al día y después de integrar.
 * También las skills de los agentes, con `revisar-skills` (SkillSpector): cada hora, sólo las que cambiaron.
 * Rutas: GET /seguridad, POST /seguridad/<repo>, POST /seguridad/<repo>/decision, POST /seguridad/@skills, POST /seguridad/@skills/visto.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { correr } from "../../src/lib/proceso";
import { NOMBRE_REPO } from "../../src/servicios/shady/mapas";
import { PedidoDecision, PedidoVista, resumirSkills, Revision, RevisionSkills, tocaRevisar, type EstadoSeguridad, type EstadoSkills } from "../../src/servicios/shady/seguridad";

const CASA = os.homedir();
const CLI = () => process.env.SEGURIDAD_CLI ?? path.join(CASA, ".local", "bin", "revisar-seguridad");
const DATOS = () => process.env.SEGURIDAD_DATOS ?? path.join(CASA, ".cache", "revisar-seguridad");
const CLI_SKILLS = () => process.env.SKILLS_CLI ?? path.join(CASA, ".local", "bin", "revisar-skills");
const ESTADO_SKILLS = () => process.env.SKILLS_ESTADO ?? path.join(CASA, ".cache", "revisar-skills", "estado.json");
const CADA_SKILLS = 3_600_000;
const LIMITE = 15 * 60_000;
const ESPERA_TRAS_FALLO = 3_600_000;

const cola = new Map<string, string>();
let activo: string | undefined;
const errores = new Map<string, { texto: string; cuando: number }>();
const leidas = new Map<string, { mtime: number; revision: Revision | null }>();
const trabajando = (repo: string) => activo === repo || cola.has(repo);
const instalado = () => existsSync(CLI());

function revisionDe(repo: string): Revision | null {
  const archivo = path.join(DATOS(), repo, "revision.json");
  try {
    const mtime = statSync(archivo).mtimeMs;
    const antes = leidas.get(repo);
    if (antes?.mtime === mtime) return antes.revision;
    const revision = Revision.safeParse(JSON.parse(readFileSync(archivo, "utf8"))).data ?? null;
    leidas.set(repo, { mtime, revision });
    return revision;
  } catch {
    return null;
  }
}

/** nice: la revisión usa varios núcleos y no debe estorbar a lo que la persona esté haciendo. */
async function comando(args: string[], cli = CLI()): Promise<void> {
  const r = await correr("nice", ["-n", "15", cli, ...args], {
    env: { ...process.env, PATH: [path.join(CASA, ".local", "bin"), process.env.PATH ?? ""].join(path.delimiter) },
    timeout: LIMITE, signal: null, permitirFallo: true,
  });
  if (r.codigo !== 0) throw new Error(r.stderr.trim().split("\n").at(-1) || "No se pudo revisar.");
}

function siguiente() {
  if (activo) return;
  const primera = cola.entries().next().value;
  if (!primera) return;
  const [repo, raiz] = primera;
  cola.delete(repo);
  activo = repo;
  void comando([raiz, "--nombre", repo, "--breve"])
    .then(() => errores.delete(repo), (e: unknown) => errores.set(repo, { texto: e instanceof Error ? e.message : "No se pudo revisar.", cuando: Date.now() }))
    .finally(() => { activo = undefined; siguiente(); });
}

/** Si ya se está revisando, se vuelve a revisar al terminar: lo que se integró pudo llegar después de leer. */
export function revisarSeguridad(repo: string, raiz: string) {
  if (!instalado() || !NOMBRE_REPO.test(repo)) return;
  errores.delete(repo);
  cola.set(repo, raiz);
  siguiente();
}

let skillsTrabajando = false;
let falloSkills: { texto: string; cuando: number } | undefined;

function skillsDe(): EstadoSkills | undefined {
  if (!existsSync(CLI_SKILLS())) return undefined;
  let resumen = null;
  try { resumen = resumirSkills(RevisionSkills.parse(JSON.parse(readFileSync(ESTADO_SKILLS(), "utf8")))); } catch { /* Todavía no se revisaron. */ }
  return { resumen, trabajando: skillsTrabajando, ...(falloSkills ? { error: falloSkills.texto } : {}) };
}

function revisarSkills() {
  if (skillsTrabajando) return;
  skillsTrabajando = true;
  void comando([], CLI_SKILLS())
    .then(() => { falloSkills = undefined; }, (e: unknown) => { falloSkills = { texto: e instanceof Error ? e.message : "No se pudo revisar.", cuando: Date.now() }; })
    .finally(() => { skillsTrabajando = false; });
}

async function atenderSkills(accion: string | undefined, leerCuerpo: () => Promise<unknown>): Promise<[number, unknown]> {
  if (!existsSync(CLI_SKILLS())) return [409, { error: "En este equipo no está la revisión de skills." }];
  if (!accion) { revisarSkills(); return [202, skillsDe()]; }
  if (accion !== "visto") return [404, { error: "No existe." }];
  if (skillsTrabajando) return [409, { error: "Se están revisando. Inténtalo cuando termine." }];
  const { skill } = PedidoVista.parse(await leerCuerpo());
  try { await comando([`--visto=${skill}`], CLI_SKILLS()); } catch (e) {
    return [409, { error: e instanceof Error ? e.message : "No se pudo guardar." }];
  }
  return [200, skillsDe()];
}

export function vigilarSeguridad(disponibles: () => Promise<Record<string, string>>) {
  const mirar = async () => {
    const skills = skillsDe();
    if (skills && Date.now() - Math.max(falloSkills?.cuando ?? 0, Date.parse(skills.resumen?.fecha ?? "") || 0) >= CADA_SKILLS) revisarSkills();
    if (!instalado()) return;
    for (const [repo, raiz] of Object.entries(await disponibles())) {
      if (trabajando(repo) || Date.now() - (errores.get(repo)?.cuando ?? 0) < ESPERA_TRAS_FALLO) continue;
      const r = await correr("git", ["rev-parse", "HEAD"], { cwd: raiz, permitirFallo: true, timeout: 5000, signal: null });
      if (tocaRevisar(revisionDe(repo), r.codigo === 0 ? r.stdout.trim() : undefined, Date.now())) revisarSeguridad(repo, raiz);
    }
  };
  const vuelta = () => void mirar().catch((e: unknown) => console.warn("[shady] No pude comprobar la seguridad de los repos", e));
  // La primera, cuando el servicio ya atendió lo que la persona vino a hacer.
  setTimeout(vuelta, 5 * 60_000).unref();
  setInterval(vuelta, 20 * 60_000).unref();
}

export function estadoSeguridad(repos: Record<string, string>): EstadoSeguridad {
  const skills = skillsDe();
  return {
    ...(skills ? { skills } : {}),
    instalado: instalado(),
    repos: Object.keys(repos).filter((r) => NOMBRE_REPO.test(r)).map((repo) => ({
      repo, revision: revisionDe(repo), trabajando: trabajando(repo), ...(errores.has(repo) ? { error: errores.get(repo)!.texto } : {}),
    })),
  };
}

/** Atiende /seguridad…; devuelve null si la ruta no es de aquí. */
export async function atenderSeguridad(metodo: string, partes: string[], repos: Record<string, string>, leerCuerpo: () => Promise<unknown>): Promise<[number, unknown] | null> {
  if (partes[0] !== "seguridad") return null;
  if (metodo === "GET" && partes.length === 1) return [200, estadoSeguridad(repos)];
  // «@» no puede ir en el nombre de un repo.
  if (metodo === "POST" && partes[1] === "@skills" && partes.length <= 3) return atenderSkills(partes[2], leerCuerpo);
  const repo = partes[1] ?? "";
  const raiz = NOMBRE_REPO.test(repo) && Object.hasOwn(repos, repo) ? repos[repo] : undefined;
  if (!raiz) return [404, { error: "No conozco ese repo." }];
  if (!instalado()) return [409, { error: "Falta la revisión de seguridad en Linux: corre «skills-seguridad» una vez." }];
  if (metodo === "POST" && partes.length === 2) {
    if (!trabajando(repo)) revisarSeguridad(repo, raiz);
    return [202, estadoSeguridad(repos)];
  }
  if (metodo === "POST" && partes.length === 3 && partes[2] === "decision") {
    if (activo === repo) return [409, { error: "Se está revisando este repo. Inténtalo cuando termine." }];
    const { id, motivo, nota } = PedidoDecision.parse(await leerCuerpo());
    try {
      // «--opción=valor»: un texto que empiece con guion no se puede tomar por otra opción.
      await comando([raiz, "--nombre", repo, ...(motivo ? [`--descartar=${id}`, `--motivo=${motivo}`, ...(nota ? [`--nota=${nota}`] : [])] : [`--reabrir=${id}`])]);
    } catch (e) {
      return [409, { error: e instanceof Error ? e.message : "No se pudo guardar." }];
    }
    return [200, estadoSeguridad(repos)];
  }
  return [404, { error: "No existe." }];
}
