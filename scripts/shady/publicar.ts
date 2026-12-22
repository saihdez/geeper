import { mkdtempSync, rmdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { destinoGithub } from "./repos";
import { createHash } from "node:crypto";
import { correr } from "../../src/lib/proceso";

export interface Cambio {
  repo: string;
  rama: string;
  ramaBase: string;
  estado: string;
  pc?: boolean;
  commitIntegrado?: string;
  publicacion?: { destino: string; commit: string; url: string };
}

const ocupados = new Set<string>();

async function ejecutar(cwd: string, programa: "git" | "gh", args: string[], error: string) {
  const r = await correr(programa, args, {
    cwd, permitirFallo: true, timeout: 60_000, signal: null,
    env: { GIT_TERMINAL_PROMPT: "0", GH_PROMPT_DISABLED: "1", GIT_NO_LAZY_FETCH: "1" },
  }).catch(() => null);
  // Los mensajes de Git pueden contener la dirección privada del remoto.
  if (!r || r.codigo !== 0) throw new Error(error);
  return r.stdout.trim();
}

const git = (cwd: string, ...args: string[]) => ejecutar(cwd, "git", args, "No pude comprobar el repositorio.");

/** Sólo referencias locales. Las dos formas de integrar dejan la rama de la tarea como segundo padre. */
async function preparar(raiz: string, cambios: Cambio[]) {
  const remoto = await git(raiz, "remote", "get-url", "--push", "--all", "origin");
  const destino = destinoGithub(remoto);
  if (!destino) return;
  const rama = await git(raiz, "branch", "--show-current");
  const integradas = cambios.filter(t => t.ramaBase === rama);
  if (!integradas.length) return;
  const lineas = await git(raiz, "for-each-ref", "--format=%(refname) %(objectname) %(symref)", "refs/heads/shady/", "refs/remotes/origin/");
  const refs = new Map(lineas.split("\n").map(l => {
    const [nombre, hash, simbolica] = l.split(" ");
    return [nombre, { hash, simbolica }];
  }));
  const base = refs.get("refs/remotes/origin/HEAD")?.simbolica?.replace(/^refs\/remotes\/origin\//, "")
    ?? (refs.has("refs/remotes/origin/main") ? "main" : "master");
  const inicio = refs.get("refs/remotes/origin/" + base)?.hash;
  if (!inicio) return;
  const porPadre = new Map(integradas.map(t => [t.commitIntegrado ?? refs.get("refs/heads/" + t.rama)?.hash, t]));
  const historia = await git(raiz, "log", "--first-parent", "--merges", "--format=%H %P", inicio + "..HEAD");
  const pendientes = new Map<Cambio, string>();
  let commit = "";
  let url: string | undefined;
  for (const linea of historia.split("\n")) {
    const [hash, , padre] = linea.split(" ");
    const t = padre && porPadre.get(padre);
    if (!t || !hash) continue;
    if (t.publicacion?.destino === destino && t.publicacion.commit === hash) {
      url = t.publicacion.url;
      break;
    }
    commit ||= hash;
    pendientes.set(t, hash);
  }
  if (!commit && !url) return;
  const cantidad = commit ? Number(await git(raiz, "rev-list", "--count", inicio + ".." + commit)) : 0;
  return { vista: { destino, base, rama, commit, cantidad, trabajos: pendientes.size, url, inicio }, pendientes, remoto };
}

function integraciones(tareas: Iterable<Cambio>, repo: string) {
  return [...tareas].filter(t => !t.pc && t.repo === repo && t.estado === "integrada");
}

export async function publicaciones(repos: Record<string, string>, tareas: Cambio[], revisarTodos = false) {
  const lista = await Promise.all(Object.entries(repos).map(async ([repo, raiz]) => {
    const cambios = integraciones(tareas, repo);
    if (!cambios.length) return;
    const plan = await preparar(raiz, cambios).catch(() => {
      if (revisarTodos) throw new Error(`No pude comprobar los pendientes de ${repo}. Revisa el repositorio e inténtalo de nuevo.`);
      return undefined;
    });
    if (plan) return { repo, ...plan.vista };
  }));
  return lista.filter(Boolean);
}

const revisar = "Cambió el repositorio. Revisa los cambios y vuelve a confirmar la publicación.";
const acceso = "Comprueba que GitHub CLI (gh) esté instalado y que hayas iniciado sesión con acceso al repo.";

interface Pedido {
  repo: string; commit: string; destino: string; base: string; inicio: string; rama: string;
}

/** Verifica Git y el acceso al PR antes de empezar a subir el lote. */
async function verificar<T extends Cambio>(raiz: string, tareas: T[], pedido: Pedido, guardar: (t: T) => void) {
  const cambios = integraciones(tareas, pedido.repo);
  let plan = await preparar(raiz, cambios);
  if (!plan) throw new Error(revisar);
  const { destino, base, rama, commit, inicio } = plan.vista;
  if (!commit || commit !== pedido.commit || destino !== pedido.destino || base !== pedido.base ||
      inicio !== pedido.inicio || rama !== pedido.rama) throw new Error(revisar);

  // Una rama por línea de trabajo. Nunca se empuja la rama principal ni se fuerza una actualización.
  const head = "shady/publicar-" + createHash("sha256").update(rama).digest("hex").slice(0, 16);
  const actual = (await git(raiz, "ls-remote", "--symref", plan.remoto, "HEAD")).split("\n");
  if (base === head || !actual.includes("ref: refs/heads/" + base + "\tHEAD"))
    throw new Error("La rama predeterminada de GitHub no coincide con la base local. Revisa origin/HEAD.");
  if (!actual.includes(inicio + "\tHEAD")) {
    await ejecutar(raiz, "git", ["fetch", "--no-tags", "--no-recurse-submodules", "--no-write-fetch-head",
      plan.remoto, "refs/heads/" + base + ":refs/remotes/origin/" + base],
      "No pude actualizar la referencia de GitHub. Revisa la conexión y los permisos del repositorio.");
    const nuevo = await preparar(raiz, cambios);
    if (!nuevo || nuevo.remoto !== plan.remoto || nuevo.vista.base !== base || nuevo.vista.rama !== rama ||
        nuevo.vista.commit !== commit || !actual.includes(nuevo.vista.inicio + "\tHEAD") ||
        nuevo.vista.cantidad !== plan.vista.cantidad) throw new Error(revisar);
    // Si la base sólo avanzó, el conjunto pendiente sólo puede reducirse.
    // Con el mismo tamaño y el mismo commit final, sigue siendo el confirmado.
    await ejecutar(raiz, "git", ["merge-base", "--is-ancestor", inicio, nuevo.vista.inicio], revisar);
    plan = nuevo;
  }
  const api = (...args: string[]) => ejecutar(raiz, "gh", ["api", "--hostname", "github.com", "repos/" + destino + "/pulls", ...args], acceso);
  const buscar = () => api("-X", "GET", "-f", "state=open", "-f", "head=" + destino.split("/")[0] + ":" + head,
    "-f", "base=" + base, "--jq", ".[0].html_url // empty");
  let url = await buscar();
  const confirmado = plan;
  return async () => {
    await ejecutar(raiz, "git", ["push", "--no-follow-tags", confirmado.remoto, commit + ":refs/heads/" + head],
      "No pude subir la rama. Revisa los permisos de Git y si hay cambios en GitHub.");
    if (!url) {
      const titulo = "Cambios integrados con ShadyAI en " + destino.split("/")[1];
      const cuerpo = "Integraciones de ShadyAI para revisar en `" + base + "`\n\n" +
        [...confirmado.pendientes.values()].reverse().map(hash => "- " + hash).join("\n");
      url = await api("-f", "title=" + titulo, "-f", "body=" + cuerpo, "-f", "head=" + head, "-f", "base=" + base,
        "--jq", ".html_url").catch(buscar);
    }
    if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/.test(url) ||
        !url.toLowerCase().startsWith("https://github.com/" + destino.toLowerCase() + "/pull/"))
      throw new Error("Se subió la rama, pero no pude confirmar el PR. Vuelve a intentarlo.");
    for (const t of tareas) {
      const integrado = confirmado.pendientes.get(t);
      if (!integrado) continue;
      t.publicacion = { destino, commit: integrado, url };
      guardar(t);
    }
    return { url };
  };
}

export async function publicarLote<T extends Cambio>(repos: Record<string, string>, tareas: T[], pedidos: Pedido[], guardar: (t: T) => void) {
  const raices = pedidos.map(({ repo }) => {
    if (!Object.hasOwn(repos, repo)) throw new Error(revisar);
    return repos[repo]!;
  });
  if (!raices.length || new Set(raices).size !== raices.length) throw new Error(revisar);
  if (raices.some(r => ocupados.has(r))) throw new Error("Ya se está publicando uno de estos repos.");
  raices.forEach(r => ocupados.add(r));
  try {
    // Esperar también a los que fallan para no soltar el bloqueo mientras siguen comprobando Git.
    const planes = await Promise.allSettled(pedidos.map((p, i) => verificar(raices[i]!, tareas, p, guardar)));
    const acciones = planes.map((plan, i) => {
      if (plan.status === "rejected") {
        const motivo = plan.reason instanceof Error ? plan.reason.message : revisar;
        throw new Error(`${pedidos[i]!.repo} · ${motivo}`);
      }
      return plan.value;
    });
    return await Promise.all(acciones.map(async (subir, i) => {
      const repo = pedidos[i]!.repo;
      try { return { repo, ...await subir() }; }
      catch (e) { return { repo, error: e instanceof Error ? e.message : "No pude publicar los cambios." }; }
    }));
  } finally {
    raices.forEach(r => ocupados.delete(r));
  }
}

export async function publicar<T extends Cambio>(raiz: string, tareas: T[], pedido: Pedido, guardar: (t: T) => void) {
  const [r] = await publicarLote({ [pedido.repo]: raiz }, tareas, [pedido], guardar);
  if (!r || "error" in r) throw new Error(r?.error ?? revisar);
  return { url: r.url };
}

async function pendientesActuales(raiz: string, repo: string, tareas: Cambio[]) {
  const plan = await preparar(raiz, integraciones(tareas, repo));
  if (!plan?.pendientes.size) throw new Error(revisar);
  const head = await git(raiz, "rev-parse", "HEAD");
  const commits = [...plan.pendientes.values()];
  const revision = createHash("sha256").update(JSON.stringify([repo, head, plan.vista, commits])).digest("hex");
  return { head, revision, commits, plan };
}

/** Sólo muestra el aporte de las integraciones, sin incluir commits independientes del usuario. */
export async function revisarPendientes(raiz: string, repo: string, tareas: Cambio[]) {
  const { revision, commits, plan } = await pendientesActuales(raiz, repo, tareas);
  let diff = "";
  const limite = 200_000;
  for (const hash of commits) {
    const parche = await git(raiz, "diff", "--no-ext-diff", "--no-textconv", "--no-color", hash + "^1", hash, "--");
    diff += hash.slice(0, 10) + "\n" + parche + "\n\n";
    if (diff.length > limite) break;
  }
  return { revision, rama: plan.vista.rama, trabajos: commits.length, diff: diff.slice(0, limite), recortado: diff.length > limite };
}

/** Ensaya toda la reversión en una copia desechable. No reescribe historia ni pisa ediciones locales. */
export async function revertirPendientes<T extends Cambio>(raiz: string, repo: string, tareas: T[], revision: string, guardar: (t: T) => void) {
  if (ocupados.has(raiz)) throw new Error("Hay otra operación en curso en este repositorio.");
  ocupados.add(raiz);
  try {
    const actual = await pendientesActuales(raiz, repo, tareas);
    if (actual.revision !== revision) throw new Error(revisar);
    const limpio = async () => {
      if (await git(raiz, "status", "--porcelain")) throw new Error("Guarda los cambios locales antes de descartar las integraciones.");
      if (await git(raiz, "branch", "--show-current") !== actual.plan.vista.rama ||
          await git(raiz, "rev-parse", "HEAD") !== actual.head) throw new Error(revisar);
    };
    await limpio();
    const dir = mkdtempSync(path.join(os.tmpdir(), "shady-revertir-"));
    const copia = path.join(dir, "copia");
    try {
      await git(raiz, "worktree", "add", "--detach", copia, actual.head);
      await ejecutar(copia, "git", ["revert", "--no-commit", "-m", "1", ...actual.commits],
        "Los cambios chocan con trabajo posterior. Se conservan las integraciones.");
      if (await git(copia, "status", "--porcelain")) {
        await ejecutar(copia, "git", ["commit", "-m", "chore(shady): revierte las integraciones pendientes"],
          "Git no pudo guardar la reversión. Se conservan los cambios.");
        const nuevo = await git(copia, "rev-parse", "HEAD");
        await limpio();
        await git(raiz, "merge", "--ff-only", nuevo);
      }
      for (const tarea of tareas) {
        if (!actual.plan.pendientes.has(tarea)) continue;
        tarea.estado = "descartada";
        guardar(tarea);
      }
    } finally {
      await git(raiz, "worktree", "remove", "--force", copia).catch(() => {});
      try { rmdirSync(dir); } catch { /* Si Git no pudo retirar la copia, conservarla. */ }
    }
  } finally {
    ocupados.delete(raiz);
  }
}
