/**
 * Terminar un PR desde el tablero de mejoras: la IA lo revisa y escribe el plan; con el «sí» de la persona lo
 * implementa en una copia aparte y ShadyAI sube los cambios a la rama del PR; con otro «sí», espera las pruebas de
 * GitHub y lo integra. La IA nunca sube ni integra: eso lo hace este archivo (docs/DECISIONES.md §91).
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { correr } from "../../src/lib/proceso";
import { REPOS } from "../../src/servicios/shady/github";
import { CAMPOS_PR, cerradoEnGithub, datosPr, evaluarPruebas, pedidoCambios, planSinCambios, publicaAlSubir, separarDescripcion, type DatosPr, type PrTarea } from "../../src/servicios/shady/prs";
import { destinoGithub } from "./repos";

export interface TareaPr { id: string; rama: string; worktree: string; estado: string; pr?: PrTarea }
type ConPr<T> = T & { pr: PrTarea };

const minuto = 60_000;
/** Al sacarlo de borrador, GitHub tarda en anotar las pruebas nuevas: antes de esto no se decide nada. */
const GRACIA = Number(process.env.SHADY_PR_GRACIA) || 1.5 * minuto;
const SIN_PRUEBAS = 2 * GRACIA;
const CADA = Math.min(20_000, GRACIA);
const TOPE = 180 * minuto;

const ref = (id: string, cual: "cabeza" | "base") => `refs/shady/pr-${id}/${cual}`;
export const refBasePr = (id: string) => ref(id, "base");

class Freno extends Error {
  constructor(mensaje: string, readonly datos: Partial<PrTarea> = {}) { super(mensaje); }
}

async function intentar(cwd: string, cmd: "git" | "gh", args: string[], timeout = 2 * minuto, env: Record<string, string> = {}) {
  return correr(cmd, args, { cwd, permitirFallo: true, timeout, signal: null, env: { GIT_TERMINAL_PROMPT: "0", GH_PROMPT_DISABLED: "1", ...env } });
}
/** El mensaje lo ve la persona: nunca lleva la salida de git, que puede incluir direcciones privadas. */
async function exigir(cwd: string, cmd: "git" | "gh", args: string[], error: string, timeout?: number, env?: Record<string, string>) {
  const r = await intentar(cwd, cmd, args, timeout, env).catch(() => null);
  if (r?.codigo !== 0) throw new Freno(error);
  return r.stdout.trim();
}

export const PR_CERRADO = "Ese PR ya está cerrado.";
const ACCESO = "No pude leer el PR en GitHub. Revisa la conexión y tu sesión de GitHub.";
export async function leerPr(cwd: string, pr: Pick<PrTarea, "producto" | "numero">): Promise<DatosPr> {
  return datosPr.parse(JSON.parse(await exigir(cwd, "gh", ["pr", "view", String(pr.numero), "-R", REPOS[pr.producto], "--json", CAMPOS_PR], ACCESO)));
}

/** Trae la rama del PR y su destino a referencias propias: no toca las ramas ni la carpeta de la persona. */
async function traer(cwd: string, id: string, cabeza: string, base: string) {
  await exigir(cwd, "git", ["fetch", "--no-tags", "--no-write-fetch-head", "origin", `+refs/heads/${cabeza}:${ref(id, "cabeza")}`, `+refs/heads/${base}:${ref(id, "base")}`],
    "No pude traer el PR desde GitHub. Revisa la conexión.");
}

/** La copia aparte, parada en la rama del PR. */
export async function copiaDelPr(raiz: string, id: string, rama: string, worktree: string, pr: Pick<PrTarea, "producto" | "numero">) {
  const remoto = await exigir(raiz, "git", ["remote", "get-url", "--push", "origin"], "No pude comprobar el repositorio.");
  if (destinoGithub(remoto)?.toLowerCase() !== REPOS[pr.producto].toLowerCase()) throw new Freno("La carpeta de este producto no corresponde a su repo de GitHub.");
  const d = await leerPr(raiz, pr);
  if (d.state !== "OPEN") throw new Freno(PR_CERRADO);
  if (d.isCrossRepository) throw new Freno("Ese PR viene de una copia ajena del repo: revísalo en GitHub.");
  if (["main", "master"].includes(d.headRefName)) throw new Freno("Ese PR sale de la rama principal: revísalo en GitHub.");
  await traer(raiz, id, d.headRefName, d.baseRefName);
  await exigir(raiz, "git", ["worktree", "add", "-b", rama, worktree, ref(id, "cabeza")], "No pude crear la copia aparte.");
  return { datos: d, sha: await exigir(worktree, "git", ["rev-parse", "HEAD"], "No pude leer la copia aparte.") };
}

/** Suma una rama a la copia. true si quedaron choques por resolver. */
async function mezclar(cwd: string, desde: string): Promise<boolean> {
  const r = await intentar(cwd, "git", ["merge", "--no-edit", desde], 5 * minuto);
  if (r.codigo === 0) return false;
  if ((await intentar(cwd, "git", ["ls-files", "-u"])).stdout.trim()) return true;
  throw new Freno("No pude traer los cambios nuevos a la copia del PR.");
}
const limpia = async (cwd: string) => !(await exigir(cwd, "git", ["status", "--porcelain"], "No pude revisar la copia del PR."));

/** El final del registro de cada prueba que falló, para que la IA vea el error real. */
async function registros(cwd: string, pr: PrTarea) {
  const partes = await Promise.all((pr.fallos ?? []).slice(0, 3).map(async (f) => {
    const trabajo = /\/actions\/runs\/\d+\/job\/(\d+)/.exec(f.url)?.[1];
    if (!trabajo) return "";
    const r = await intentar(cwd, "gh", ["run", "view", "--job", trabajo, "--log-failed", "-R", REPOS[pr.producto]]).catch(() => null);
    return r?.codigo === 0 ? `${f.nombre}\n${r.stdout.slice(-3000)}` : "";
  }));
  return partes.filter(Boolean).join("\n\n");
}

export interface DatosFlujo<T extends TareaPr> {
  /** ¿Sigue en la lista? (pudo borrarse mientras se esperaba). */
  viva: (t: T) => boolean;
  raiz: (t: T) => string | undefined;
  guardar: (t: T) => void;
  /** Guarda en la rama de la copia lo que dejó el agente. */
  confirmar: (t: T, mensaje: string) => Promise<void>;
  /** Trae a la carpeta de la persona lo que se integró, si esa carpeta trabaja en la rama del PR. */
  alDia: (t: T, raiz: string) => Promise<void>;
}

/** El PR se volvió a abrir en GitHub: se sigue donde estaba, pero lo que iba a integrarse se revisa otra vez. */
function reabrirPr(pr: PrTarea) {
  delete pr.cerradoEnGithub;
  if (pr.fase === "revisar") {
    pr.problema = "El PR se volvió a abrir. Revisa los cambios antes de integrar.";
    pr.arreglable = true;
  } else delete pr.problema;
}

export function flujoPr<T extends TareaPr>(d: DatosFlujo<T>) {
  const vigilando = new Set<string>();
  const poner = (t: ConPr<T>, datos: Partial<PrTarea>) => { Object.assign(t.pr, datos); d.guardar(t); };
  const LIMPIO = { cerradoEnGithub: undefined, problema: undefined, arreglable: undefined, fallos: undefined, esperando: undefined, sinPruebas: undefined };
  const frenar = (t: ConPr<T>, e: unknown) => poner(t, {
    ...LIMPIO, fase: "revisar", problema: e instanceof Freno ? e.message : "Algo falló al hablar con GitHub. Vuelve a intentarlo.", ...(e instanceof Freno ? e.datos : {}),
  });

  /** Pone la copia al día y arma el pedido para que la IA haga los cambios. */
  async function prepararCambios(t: ConPr<T>, texto?: string): Promise<string> {
    const { pr } = t;
    let choca = false;
    // Con algo a medias en la copia, primero lo termina el agente.
    if (!await limpia(t.worktree)) choca = !!(await intentar(t.worktree, "git", ["ls-files", "-u"])).stdout.trim();
    else {
      await traer(t.worktree, t.id, pr.cabeza, pr.base);
      choca = await mezclar(t.worktree, ref(t.id, "cabeza")) || await mezclar(t.worktree, ref(t.id, "base"));
      // Lo ya guardado en esa rama en la PC y sin subir también es parte de la versión.
      const local = `refs/heads/${pr.cabeza}`;
      if (!choca && publicaAlSubir(pr) && (await intentar(t.worktree, "git", ["rev-parse", "--verify", "-q", local])).codigo === 0) choca = await mezclar(t.worktree, local);
    }
    return pedidoCambios({ plan: pr.fase === "plan", texto, problema: pr.problema, registros: await registros(t.worktree, pr), choca, base: pr.base });
  }

  /** Sin forzar: si la rama avanzó, GitHub lo rechaza. Los controles del repo antes de subir pueden tardar. */
  const empujar = ({ worktree, pr }: ConPr<T>) => exigir(worktree, "git", ["push", "--no-follow-tags", "origin", `HEAD:refs/heads/${pr.cabeza}`],
    "No pude subir los cambios al PR: falló la conexión o un control del repo.", 15 * minuto,
    // El permiso que pide docs/EN-VIVO.md: aquí sólo se llega con el «Integrar» de la persona, que avisa que publica.
    publicaAlSubir(pr) ? { GEEPER_RELEASE: "1" } : undefined);

  async function subir(t: ConPr<T>, descripcion?: string) {
    const { pr } = t;
    poner(t, { ...LIMPIO, fase: "subir" });
    try {
      const abiertos = (await exigir(t.worktree, "git", ["diff", "--name-only", "--diff-filter=U", "-z"], "No pude revisar la copia del PR.")).split("\0").filter(Boolean);
      if (abiertos.some((a) => { const f = path.join(t.worktree, a); return existsSync(f) && /^(<{7}|>{7}) /m.test(readFileSync(f, "utf8")); }))
        throw new Freno("Quedaron choques sin resolver en los archivos.", { arreglable: true });
      try { await d.confirmar(t, `chore(shady): completa el PR ${pr.numero}`); }
      catch (e) { throw new Freno(e instanceof Error ? e.message : "No pude guardar los cambios.", { arreglable: true }); }
      await traer(t.worktree, t.id, pr.cabeza, pr.base);
      if (await mezclar(t.worktree, ref(t.id, "cabeza"))) {
        await intentar(t.worktree, "git", ["merge", "--abort"]);
        throw new Freno("Alguien más cambió este PR mientras tanto y choca con lo hecho aquí.", { arreglable: true });
      }
      // El dueño puede cerrar el PR mientras trabaja el agente. Conserva el commit local.
      const remoto = await leerPr(t.worktree, pr);
      if (remoto.state !== "OPEN") {
        poner(t, { ...LIMPIO, fase: "revisar", cerradoEnGithub: remoto.state === "CLOSED",
          problema: remoto.state === "CLOSED" ? PR_CERRADO : "El PR ya se integró. Los cambios locales se conservan en esta copia." });
        return;
      }
      if (remoto.isCrossRepository || remoto.headRefName !== pr.cabeza || remoto.baseRefName !== pr.base) {
        throw new Freno("Las ramas del PR cambiaron. Revisa la copia antes de subir.");
      }
      const porSubir = publicaAlSubir(pr);
      if (!porSubir) await empujar(t);
      if (descripcion) await intentar(t.worktree, "gh", ["pr", "edit", String(pr.numero), "-R", REPOS[pr.producto], "--body", descripcion]).catch(() => null);
      poner(t, { fase: "revisar", porSubir: porSubir || undefined, sha: await exigir(t.worktree, "git", ["rev-parse", "HEAD"], "No pude leer la copia del PR.") });
    } catch (e) {
      frenar(t, e instanceof Freno && !e.datos.arreglable ? new Freno(e.message, { arreglable: true }) : e);
    }
  }

  /** El agente terminó una vuelta sin errores. */
  function alTerminar(t: ConPr<T>, texto: string) {
    if (t.pr.fase === "plan") return poner(t, { plan: texto, fase: planSinCambios(texto) ? "revisar" : "plan" });
    const { resumen, descripcion } = separarDescripcion(texto);
    poner(t, { resumen });
    void subir(t, descripcion);
  }

  async function terminar(t: ConPr<T>) {
    const raiz = d.raiz(t);
    t.estado = "integrada";
    poner(t, { ...LIMPIO, fase: "integrado" });
    if (raiz) {
      if (publicaAlSubir(t.pr)) await d.alDia(t, raiz);
      await intentar(raiz, "git", ["worktree", "remove", "--force", t.worktree]);
      await intentar(raiz, "git", ["branch", "-D", t.rama]);
      await olvidar(raiz, t.id);
    }
  }

  /** Una mirada al PR en GitHub: integra si está todo bien; si algo lo impide, lanza Freno. */
  async function mirar(t: ConPr<T>) {
    const { pr } = t;
    const cwd = t.worktree;
    const g = await leerPr(cwd, pr);
    if (pr.fase !== "integrar") return;
    if (g.state === "MERGED") return terminar(t);
    if (g.state === "CLOSED") throw new Freno(PR_CERRADO, { cerradoEnGithub: true });
    const lleva = Date.now() - pr.desde!;
    if (g.baseRefName !== pr.base) throw new Freno(`Este PR ahora entra en ${g.baseRefName}, no en ${pr.base}. Descártalo aquí y empieza de nuevo.`);
    if (pr.porSubir) {
      // Hasta aquí se puede cancelar sin que se publique nada.
      if (lleva < GRACIA) return;
      try { await empujar(t); }
      catch (e) { throw e instanceof Freno ? new Freno(e.message, { arreglable: true }) : e; }
      return poner(t, { porSubir: undefined, desde: Date.now() });
    }
    if (g.headRefOid !== pr.sha) {
      if (lleva < GRACIA) return;
      throw new Freno("El PR cambió en GitHub después de tu revisión.", { arreglable: true });
    }
    if (g.mergeable === "CONFLICTING") throw new Freno(`Choca con cambios nuevos de ${pr.base}.`, { arreglable: true });
    if (g.isDraft) {
      await exigir(cwd, "gh", ["pr", "ready", String(pr.numero), "-R", REPOS[pr.producto]], "No pude sacar el PR de borrador.");
      return poner(t, { desde: Date.now() });
    }
    if (lleva < GRACIA || g.mergeable === "UNKNOWN") return;
    const { fallos, esperando, hay } = evaluarPruebas(pr.producto, pr.base, g.statusCheckRollup);
    if (fallos.length) throw new Freno(`Fallaron pruebas en GitHub: ${fallos.map((f) => f.nombre).join(", ")}.`, { arreglable: true, fallos });
    if (esperando.length) {
      if (lleva > TOPE) throw new Freno(`Las pruebas de GitHub tardan demasiado: ${esperando.join(", ")}.`);
      if (esperando.join() !== pr.esperando?.join()) poner(t, { esperando });
      return;
    }
    if (!hay && !pr.sinPruebas) {
      if (lleva < SIN_PRUEBAS) return;
      throw new Freno("GitHub no corrió ninguna prueba para este PR.", { sinPruebas: true });
    }
    // --match-head-commit: GitHub lo rechaza si entró otro commit después de esta mirada.
    await exigir(cwd, "gh", ["pr", "merge", String(pr.numero), "-R", REPOS[pr.producto], "--merge", "--match-head-commit", pr.sha], "GitHub no dejó integrar el PR. Ábrelo en GitHub para ver el motivo.");
    await terminar(t);
  }

  async function vigilar(t: ConPr<T>) {
    if (vigilando.has(t.id)) return;
    vigilando.add(t.id);
    let sinRed = 0;
    try {
      while (d.viva(t) && t.pr.fase === "integrar") {
        try {
          await mirar(t);
          sinRed = 0;
        } catch (e) {
          // Un corte de red no cancela la espera; varios seguidos, sí.
          if (e instanceof Freno && e.message === ACCESO && ++sinRed < 10) { /* se vuelve a mirar */ }
          else if (t.pr.fase === "integrar") frenar(t, e);
        }
        if (t.pr.fase === "integrar") await new Promise((r) => setTimeout(r, CADA));
      }
    } finally {
      vigilando.delete(t.id);
    }
  }

  function integrar(t: ConPr<T>, sinPruebas = false) {
    poner(t, { ...LIMPIO, fase: "integrar", desde: Date.now(), sinPruebas: sinPruebas || undefined });
    void vigilar(t);
  }

  /** Al encender el servicio: sigue lo que la persona ya había aprobado. */
  function reanudar(t: ConPr<T>) {
    if (t.estado !== "lista") return;
    if (t.pr.fase === "subir") void subir(t);
    if (t.pr.fase === "integrar") void vigilar(t);
  }

  /** Vuelve a mirar en GitHub un PR que aparecía cerrado: pudo abrirse otra vez o quedar integrado. */
  async function comprobarCierre(t: ConPr<T>): Promise<string | null> {
    const { pr } = t;
    if (!cerradoEnGithub(pr)) return null;
    const remoto = await leerPr(t.worktree, pr);
    if (!d.viva(t) || !cerradoEnGithub(pr) || !["lista", "error"].includes(t.estado)) {
      return "La tarea cambió. Vuelve a abrirla.";
    }
    if (remoto.state === "OPEN" && !remoto.isCrossRepository && remoto.headRefName === pr.cabeza && remoto.baseRefName === pr.base) reabrirPr(pr);
    else if (remoto.state === "MERGED") {
      pr.fase = "integrado";
      t.estado = "integrada";
      delete pr.cerradoEnGithub;
      delete pr.problema;
    } else return "El PR sigue cerrado o cambiaron sus ramas.";
    d.guardar(t);
    return null;
  }

  return { comprobarCierre, prepararCambios, alTerminar, integrar, reanudar, soltar: (t: ConPr<T>) => { if (t.pr.fase === "integrar") poner(t, { ...LIMPIO, fase: "revisar" }); } };
}

/** Borra las referencias que se trajeron para un PR. */
export async function olvidar(raiz: string, id: string) {
  for (const cual of ["cabeza", "base"] as const) await intentar(raiz, "git", ["update-ref", "-d", ref(id, cual)]);
}
