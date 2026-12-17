import { createHash } from "node:crypto";
import { correr } from "../../src/lib/proceso";

interface Cambio {
  repo: string;
  rama: string;
  ramaBase: string;
  estado: string;
  pc?: boolean;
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
const origen = /^(?:https:\/\/github\.com\/|(?:ssh:\/\/)?git@github\.com[:/])([\w.-]+\/[\w.-]+?)(?:\.git)?$/i;

/** Sólo referencias locales. Las dos formas de integrar dejan la rama de la tarea como segundo padre. */
async function preparar(raiz: string, cambios: Cambio[]) {
  const remoto = await git(raiz, "remote", "get-url", "--push", "--all", "origin");
  const destino = origen.exec(remoto)?.[1];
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
  const porPadre = new Map(integradas.map(t => [refs.get("refs/heads/" + t.rama)?.hash, t]));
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
  return { vista: { destino, base, rama, commit, cantidad, url, inicio }, pendientes, remoto };
}

function integraciones(tareas: Iterable<Cambio>, repo: string) {
  return [...tareas].filter(t => !t.pc && t.repo === repo && t.estado === "integrada");
}

export async function publicaciones(repos: Record<string, string>, tareas: Cambio[]) {
  const lista = await Promise.all(Object.entries(repos).map(async ([repo, raiz]) => {
    const cambios = integraciones(tareas, repo);
    if (!cambios.length) return;
    const plan = await preparar(raiz, cambios).catch(() => undefined);
    if (plan) return { repo, ...plan.vista };
  }));
  return lista.filter(Boolean);
}

const revisar = "Cambió el repositorio. Revisa los cambios y vuelve a confirmar la publicación.";
const acceso = "Comprueba que GitHub CLI (gh) esté instalado y que hayas iniciado sesión con acceso al repo.";

export async function publicar<T extends Cambio>(raiz: string, tareas: T[], pedido: {
  repo: string; commit: string; destino: string; base: string; inicio: string; rama: string;
}, guardar: (t: T) => void) {
  if (ocupados.has(raiz)) throw new Error("Ya se está publicando este repo.");
  ocupados.add(raiz);
  try {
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
    await ejecutar(raiz, "git", ["push", "--no-follow-tags", plan.remoto, commit + ":refs/heads/" + head],
      "No pude subir la rama. Revisa los permisos de Git y si hay cambios en GitHub.");
    if (!url) {
      const titulo = "Cambios integrados con ShadyAI en " + destino.split("/")[1];
      const cuerpo = "Integraciones de ShadyAI para revisar en `" + base + "`\n\n" +
        [...plan.pendientes.values()].reverse().map(hash => "- " + hash).join("\n");
      url = await api("-f", "title=" + titulo, "-f", "body=" + cuerpo, "-f", "head=" + head, "-f", "base=" + base,
        "--jq", ".html_url").catch(buscar);
    }
    if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/.test(url) ||
        !url.toLowerCase().startsWith("https://github.com/" + destino.toLowerCase() + "/pull/"))
      throw new Error("Se subió la rama, pero no pude confirmar el PR. Vuelve a intentarlo.");
    for (const t of tareas) {
      const integrado = plan.pendientes.get(t);
      if (!integrado) continue;
      t.publicacion = { destino, commit: integrado, url };
      guardar(t);
    }
    return { url };
  } finally {
    ocupados.delete(raiz);
  }
}
