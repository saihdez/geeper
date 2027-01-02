/**
 * Un GitHub de mentira para probar «Cuéntanos» sin secretos ni red: atiende las pocas rutas de la API
 * de issues que usa el relevo (buzon/src/manejar.ts) y guarda los issues en un JSON que se puede leer
 * y cambiar a mano (por ejemplo, poner la etiqueta `estado:hecha` para ver cómo lo muestra la app).
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { manejar, memoriaNueva } from "../../buzon/src/manejar.js";

export interface IssueFalso {
  number: number;
  title: string;
  body: string;
  /** Etiquetas como texto: `nuevo`, `tipo:idea`, `estado:recibida`… */
  labels: string[];
  state: "open" | "closed";
  created_at: string;
  state_reason?: "completed" | "not_planned" | null;
  /** Comentarios, sólo su texto. */
  comentarios?: string[];
}

export interface Almacen {
  leer(): IssueFalso[];
  guardar(issues: IssueFalso[]): void;
}

export function almacenEnMemoria(inicial: IssueFalso[] = []): Almacen {
  let issues = inicial;
  return { leer: () => issues, guardar: (i) => void (issues = i) };
}

export function almacenEnArchivo(archivo: string): Almacen {
  return {
    leer() {
      try {
        return (JSON.parse(fs.readFileSync(archivo, "utf8")) as { issues: IssueFalso[] }).issues;
      } catch {
        return [];
      }
    },
    guardar(issues) {
      fs.mkdirSync(path.dirname(archivo), { recursive: true });
      fs.writeFileSync(archivo, `${JSON.stringify({ issues }, null, 2)}\n`);
    },
  };
}

const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { "content-type": "application/json" } });
const comoGitHub = (i: IssueFalso) => ({ ...i, labels: i.labels.map((name) => ({ name })) });

export interface GithubFalso {
  fetch: typeof fetch;
  /** Los pedidos que llegaron, para las pruebas: método, ruta y cuerpo. */
  pedidos: { metodo: string; ruta: string; cuerpo: unknown; cabeceras: Record<string, string> }[];
}

interface Pedido {
  url: URL;
  metodo: string;
  ruta: string;
  cuerpo: unknown;
  issues: IssueFalso[];
  almacen: Almacen;
  ahora: () => number;
}

const noEncontrado = () => json({ message: "Not Found" }, 404);

function crearIssue({ cuerpo, issues, almacen, ahora }: Pedido): Response {
  const c = cuerpo as { title: string; body: string; labels?: string[] };
  const nuevo: IssueFalso = { number: Math.max(0, ...issues.map((i) => i.number)) + 1, title: c.title, body: c.body, labels: c.labels ?? [], state: "open", created_at: new Date(ahora()).toISOString() };
  almacen.guardar([...issues, nuevo]);
  return json(comoGitHub(nuevo), 201);
}

function listarIssues({ url, issues }: Pedido): Response {
  const porPagina = Number(url.searchParams.get("per_page") ?? "30");
  const pagina = Number(url.searchParams.get("page") ?? "1");
  const etiquetas = (url.searchParams.get("labels") ?? "").split(",").filter(Boolean);
  const estado = url.searchParams.get("state") ?? "open";
  const lista = issues
    .filter((i) => (estado === "all" || i.state === estado) && etiquetas.every((e) => i.labels.includes(e)))
    .sort((a, b) => b.number - a.number);
  return json(lista.slice((pagina - 1) * porPagina, pagina * porPagina).map(comoGitHub));
}

function comentarIssue({ cuerpo, issues, almacen }: Pedido, numero: number): Response {
  const issue = issues.find((i) => i.number === numero);
  if (!issue) return noEncontrado();
  issue.comentarios = [...(issue.comentarios ?? []), (cuerpo as { body: string }).body];
  almacen.guardar(issues);
  return json({ id: issue.comentarios.length }, 201);
}

function atenderIssue({ metodo, cuerpo, issues, almacen }: Pedido, numero: number): Response {
  const issue = issues.find((i) => i.number === numero);
  if (!issue) return noEncontrado();
  if (metodo === "GET") return json(comoGitHub(issue));
  if (metodo === "PATCH") {
    const c = cuerpo as Partial<Pick<IssueFalso, "title" | "body" | "labels" | "state">>;
    Object.assign(issue, c);
    almacen.guardar(issues);
    return json(comoGitHub(issue));
  }
  return noEncontrado();
}

function responder(p: Pedido): Response {
  if (p.ruta === "/issues" && p.metodo === "POST") return crearIssue(p);
  if (p.ruta === "/issues" && p.metodo === "GET") return listarIssues(p);
  const comentario = /^\/issues\/(\d+)\/comments$/.exec(p.ruta);
  if (comentario && p.metodo === "POST") return comentarIssue(p, Number(comentario[1]));
  const uno = /^\/issues\/(\d+)$/.exec(p.ruta);
  if (uno) return atenderIssue(p, Number(uno[1]));
  return noEncontrado();
}

/** `fetch` que responde como api.github.com para un solo repo. Cualquier otra dirección da un error de red. */
export function githubFalso(almacen: Almacen, ahora: () => number = Date.now): GithubFalso {
  const pedidos: GithubFalso["pedidos"] = [];
  const hacer = async (entrada: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof entrada === "string" || entrada instanceof URL ? entrada : entrada.url);
    if (url.host !== "api.github.com") throw new TypeError("fetch failed");
    const metodo = (init?.method ?? "GET").toUpperCase();
    const ruta = url.pathname.replace(/^\/repos\/[^/]+\/[^/]+/, "");
    const cuerpo: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    pedidos.push({ metodo, ruta: `${ruta}${url.search}`, cuerpo, cabeceras: Object.fromEntries(new Headers(init?.headers).entries()) });
    return responder({ url, metodo, ruta, cuerpo, issues: almacen.leer(), almacen, ahora });
  };
  return { fetch: hacer as typeof fetch, pedidos };
}

// ── El relevo entero, en esta PC ─────────────────────────────────────────────────────────────────

/** Los valores de mentira con los que corre el relevo local (scripts/opiniones/buzon-local.ts y las pruebas). */
export const ENTORNO_FALSO = { BUZON_GITHUB_TOKEN: "falso", BUZON_REPO: "falso/geeper-buzon", BUZON_SECRETO: "secreto-de-mentira-solo-para-pruebas-locales" };

export function servirBuzonFalso(archivo: string, puerto: number): Promise<http.Server> {
  const gh = githubFalso(almacenEnArchivo(archivo));
  const memoria = memoriaNueva();
  const servidor = http.createServer((req, res) => {
    void (async () => {
      const trozos: Buffer[] = [];
      for await (const t of req) trozos.push(t as Buffer);
      const cabeceras = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") cabeceras.set(k, v);
      const conCuerpo = req.method !== "GET" && req.method !== "HEAD";
      const pedido = new Request(`http://127.0.0.1:${puerto}${req.url ?? "/"}`, { method: req.method, headers: cabeceras, body: conCuerpo ? Buffer.concat(trozos) : undefined });
      const r = await manejar(pedido, { fetch: gh.fetch, env: ENTORNO_FALSO, ahora: Date.now, memoria });
      res.writeHead(r.status, Object.fromEntries(r.headers.entries()));
      res.end(await r.text());
    })().catch(() => {
      res.writeHead(500).end();
    });
  });
  return new Promise((ok, mal) => {
    servidor.once("error", mal);
    // Sólo esta PC: no se abre a la red.
    servidor.listen(puerto, "127.0.0.1", () => ok(servidor));
  });
}
