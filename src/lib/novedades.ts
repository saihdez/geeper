/**
 * Novedades de los repos integrados (docs/fuentes.json): versiones publicadas después de la que usa
 * Geeper y commits posteriores a la última revisión. Consulta GitHub (y npm para Hyperframes) como
 * mucho una vez al día; el resultado queda en ~/geeper-data/novedades.json. No cambia nada: la UI
 * ofrece actualizar las apps de Media y, para el resto, la skill `/novedades` revisa y propone.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { escribirAtomico } from "./archivos";
import { dirDatos, RAIZ_REPO } from "./rutas";

const Fuente = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  repo: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
  tipo: z.enum(["release", "commits", "npm"]),
  como: z.array(z.enum(["binario", "web", "codigo", "servicio"])),
  version: z.string().optional(),
  commit: z.string().regex(/^[0-9a-f]{7,40}$/).optional(),
  paquete: z.string().optional(),
  ruta: z.string().optional(),
  revisado: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  que: z.string(),
  archivos: z.array(z.string()).optional(),
  docs: z.string().optional(),
  pruebas: z.array(z.string()).optional(),
  /**
   * Ya no se sigue (p. ej. el autor borró el repo): queda registrada con el motivo, pero no se consulta.
   * Lo que se integró sigue en Geeper; `copia` apunta, sólo como referencia, a una copia fiel.
   */
  archivada: z.object({ fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), motivo: z.string(), copia: z.string().optional() }).optional(),
});
export type Fuente = z.infer<typeof Fuente>;
const Registro = z.object({ fuentes: z.array(Fuente) }).passthrough();

export const rutaFuentes = () => path.join(RAIZ_REPO, "docs", "fuentes.json");

export async function leerFuentes(archivo = rutaFuentes()): Promise<Fuente[]> {
  return Registro.parse(JSON.parse(await fs.readFile(archivo, "utf8"))).fuentes;
}

/** «v0.24.1» → [0, 24, 1]. Compara números; lo que no es número cuenta como 0. */
const partes = (v: string) => v.replace(/^v/i, "").split(/[.+-]/).slice(0, 3).map((x) => Number.parseInt(x, 10) || 0);
export function compararVersiones(a: string, b: string): number {
  const [x, y] = [partes(a), partes(b)];
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}

export interface Lanzamiento {
  version: string;
  fecha: string;
  url: string;
  /** Notas de la versión, recortadas. */
  notas: string;
}
export interface CommitNuevo {
  sha: string;
  fecha: string;
  mensaje: string;
  url: string;
}
export interface Novedad {
  id: string;
  repo: string;
  como: Fuente["como"];
  que: string;
  base: { version?: string; commit?: string; revisado: string };
  nuevas: Lanzamiento[];
  commits: CommitNuevo[];
  /** Hay commits más allá de los que se listan. */
  masCommits: boolean;
  /** Por qué no se pudo revisar esta vez; lo demás es lo último que se supo. */
  error?: string;
  /** Falló sólo porque se acabó el cupo de GitHub: se vuelve a revisar solo. */
  enEspera?: boolean;
  /** Última vez que GitHub contestó por esta fuente (ISO). */
  consultada?: string;
}
export interface Informe {
  fecha: string;
  /** Hasta cuándo no se le pregunta más a GitHub (ISO), si se acabó el cupo. */
  limiteHasta?: string;
  novedades: Novedad[];
}

const MAX_COMMITS = 30;
const MAX_NOTAS = 4000;
const recortar = (s: string) => (s.length > MAX_NOTAS ? `${s.slice(0, MAX_NOTAS)}\n…` : s);

type Pedir = (url: string) => Promise<unknown>;

/** Respuesta guardada de una consulta, con su ETag: si GitHub responde 304, se reutiliza (TER-08). */
export interface Guardada {
  etag: string;
  cuerpo: unknown;
}

/**
 * De una respuesta, sólo lo que `consultar` lee. GitHub manda también el código de cada cambio: guardarlo
 * entero hacía crecer el archivo de respuestas a decenas de MB.
 */
export function resumir(cuerpo: unknown): unknown {
  type Crudo = Record<string, unknown> & { commit?: { message?: string; committer?: { date?: string } }; commits?: unknown[] };
  const uno = (x: Crudo) =>
    "tag_name" in x
      ? { tag_name: x.tag_name, published_at: x.published_at, html_url: x.html_url, draft: x.draft, prerelease: x.prerelease, body: typeof x.body === "string" ? x.body.slice(0, MAX_NOTAS + 1) : undefined }
      : "sha" in x
        ? { sha: x.sha, html_url: x.html_url, commit: { message: (x.commit?.message ?? "").split("\n")[0], committer: { date: x.commit?.committer?.date } } }
        : x;
  if (Array.isArray(cuerpo)) return (cuerpo as Crudo[]).map(uno);
  const c = cuerpo as Crudo | null;
  if (Array.isArray(c?.commits)) return { total_commits: c.total_commits ?? c.commits.length, commits: (c.commits as Crudo[]).slice(-(MAX_COMMITS + 1)).map(uno) };
  if (c && typeof c.time === "object") return { time: c.time };
  return cuerpo;
}

/** Se acabó el cupo de GitHub: 60 consultas por hora por conexión sin token. */
class LimiteGithub extends Error {
  constructor() {
    super("GitHub limitó las consultas por ahora; se vuelve a intentar más tarde");
  }
}
/** Consultas que se dejan sin usar: el mismo cupo lo necesitan Apps y las fichas para ver versiones nuevas. */
const RESERVA = 15;
/** Hasta cuándo no preguntarle a GitHub (ms); 0, sin límite. */
export interface Limite { hasta: number }

/** Cuándo se puede volver a preguntar según las cabeceras, o 0 si todavía queda cupo. */
function esperaDe(r: Response): number {
  const quedan = Number(r.headers.get("x-ratelimit-remaining") ?? Number.NaN);
  const vuelve = Number(r.headers.get("x-ratelimit-reset")) * 1000;
  if (quedan <= RESERVA && vuelve > 0) return vuelve;
  if (r.status !== 403 && r.status !== 429) return 0;
  return Date.now() + (Number(r.headers.get("retry-after")) || 600) * 1000;
}

/**
 * Pide JSON con reintentos. Con `memoria` manda `If-None-Match` con el ETag de la última respuesta de
 * esa URL: un 304 devuelve lo guardado sin bajarlo otra vez. Cuando queda poco cupo anota en `limite`
 * hasta cuándo esperar y no le pregunta más a GitHub.
 * `hacerFetch` se inyecta en las pruebas.
 */
export function crearPedidor(memoria: Map<string, Guardada> = new Map(), hacerFetch: typeof fetch = fetch, limite: Limite = { hasta: 0 }): Pedir {
  return async (url) => {
    const deGithub = url.startsWith("https://api.github.com/");
    if (deGithub && Date.now() < limite.hasta) throw new LimiteGithub();
    const headers: Record<string, string> = { "user-agent": "geeper-novedades", accept: "application/vnd.github+json" };
    // Opcional: con un token sube el límite de GitHub (60 consultas por hora sin él).
    if (process.env.GITHUB_TOKEN && deGithub) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
    const previa = memoria.get(url);
    if (previa) headers["if-none-match"] = previa.etag;
    // La conexión con GitHub a veces tarda o se corta: tres intentos con pausa creciente.
    for (let i = 1; ; i++) {
      try {
        const r = await hacerFetch(url, { headers, signal: AbortSignal.timeout(60_000) });
        if (deGithub) limite.hasta = Math.max(limite.hasta, esperaDe(r));
        if (r.status === 304 && previa) return previa.cuerpo;
        if (deGithub && (r.status === 403 || r.status === 429)) throw new LimiteGithub();
        if (!r.ok) throw new Error(`${new URL(url).host} respondió ${r.status}`);
        const cuerpo = resumir(await r.json());
        const etag = r.headers.get("etag");
        if (etag) memoria.set(url, { etag, cuerpo });
        return cuerpo;
      } catch (e) {
        if (e instanceof LimiteGithub) throw e;
        const http = e instanceof Error && /respondió/.test(e.message);
        if (http || i >= 3) throw new Error(http ? (e as Error).message : `No se pudo conectar con ${new URL(url).host} (${e instanceof Error ? e.message : String(e)})`);
        await new Promise((r) => setTimeout(r, 2000 * i));
      }
    }
  };
}

const pedirJson: Pedir = crearPedidor();

interface CommitGh {
  sha: string;
  html_url: string;
  commit: { message: string; committer?: { date?: string } };
}

/** Lo nuevo de una fuente respecto de su base. `pedir` se inyecta en las pruebas. */
export async function consultar(f: Fuente, pedir: Pedir = pedirJson): Promise<Novedad> {
  const n: Novedad = { id: f.id, repo: f.repo, como: f.como, que: f.que, base: { version: f.version, commit: f.commit, revisado: f.revisado }, nuevas: [], commits: [], masCommits: false };
  try {
    if (f.tipo === "release") {
      const rels = (await pedir(`https://api.github.com/repos/${f.repo}/releases?per_page=20`)) as { tag_name: string; published_at: string; html_url: string; body?: string; draft?: boolean; prerelease?: boolean }[];
      n.nuevas = rels
        .filter((r) => !r.draft && !r.prerelease)
        .filter((r) => (f.version ? compararVersiones(r.tag_name, f.version) > 0 : r.published_at.slice(0, 10) > f.revisado))
        .map((r) => ({ version: r.tag_name.replace(/^v/i, ""), fecha: r.published_at.slice(0, 10), url: r.html_url, notas: recortar(r.body ?? "") }))
        .sort((a, b) => compararVersiones(b.version, a.version));
    } else if (f.tipo === "npm") {
      const j = (await pedir(`https://registry.npmjs.org/${f.paquete ?? f.id}`)) as { time?: Record<string, string> };
      n.nuevas = Object.entries(j.time ?? {})
        .filter(([v]) => /^\d+\.\d+\.\d+$/.test(v) && (!f.version || compararVersiones(v, f.version) > 0))
        .map(([v, fecha]) => ({ version: v, fecha: fecha.slice(0, 10), url: `https://github.com/${f.repo}/releases/tag/v${v}`, notas: "" }))
        .sort((a, b) => compararVersiones(b.version, a.version));
    }
    if (f.tipo === "commits" || f.como.includes("codigo")) {
      const comoNuevos = (cs: CommitGh[]) =>
        cs
          .filter((c) => !f.commit || !c.sha.startsWith(f.commit))
          .slice(0, MAX_COMMITS)
          .map((c) => ({ sha: c.sha.slice(0, 7), fecha: (c.commit.committer?.date ?? "").slice(0, 10), mensaje: c.commit.message.split("\n")[0]!.slice(0, 200), url: c.html_url }));
      // Con un commit fijado y sin ruta: lo que vino después de ese commit, no lo fechado después de la
      // revisión (un commit viejo que se fusiona tarde también cuenta). Si GitHub no conoce el commit,
      // se cae a la fecha.
      let hecho = false;
      if (f.commit && !f.ruta) {
        try {
          const cmp = (await pedir(`https://api.github.com/repos/${f.repo}/compare/${f.commit}...HEAD`)) as { total_commits?: number; commits?: CommitGh[] };
          const cs = [...(cmp.commits ?? [])].reverse(); // GitHub los da del más viejo al más nuevo.
          n.commits = comoNuevos(cs);
          n.masCommits = (cmp.total_commits ?? cs.length) > n.commits.length;
          hecho = true;
        } catch (e) {
          if (!(e instanceof Error && /respondió 404|sin respuesta guardada/.test(e.message))) throw e;
        }
      }
      if (!hecho) {
        const q = new URLSearchParams({ since: `${f.revisado}T00:00:00Z`, per_page: String(MAX_COMMITS) });
        if (f.ruta) q.set("path", f.ruta);
        const cs = (await pedir(`https://api.github.com/repos/${f.repo}/commits?${q}`)) as CommitGh[];
        n.commits = comoNuevos(cs);
        n.masCommits = cs.length === MAX_COMMITS;
      }
    }
  } catch (e) {
    n.error = e instanceof Error ? e.message : String(e);
    if (e instanceof LimiteGithub) n.enEspera = true;
  }
  return n;
}

export const tieneNovedades = (n: Novedad) => n.nuevas.length > 0 || n.commits.length > 0;

const rutaCache = () => path.join(dirDatos(), "novedades.json");
const rutaEtags = () => path.join(dirDatos(), "novedades-etag.json");
const UN_DIA = 24 * 60 * 60 * 1000;
const UNA_HORA = 60 * 60 * 1000;

export async function leerCache(): Promise<Informe | null> {
  try {
    return JSON.parse(await fs.readFile(rutaCache(), "utf8")) as Informe;
  } catch {
    return null;
  }
}

/**
 * Un informe vale un día; uno con errores, sólo una hora (TER-08), o hasta que GitHub vuelva a dar cupo:
 * así lo que faltó se completa en la vuelta siguiente.
 */
export function informeFresco(inf: Informe | null, ahora = Date.now()): inf is Informe {
  if (!inf) return false;
  const edad = ahora - Date.parse(inf.fecha);
  if (!inf.novedades.some((n) => n.error)) return edad < UN_DIA;
  return inf.limiteHasta ? ahora < Date.parse(inf.limiteHasta) : edad < UNA_HORA;
}

async function leerEtags(): Promise<Map<string, Guardada>> {
  try {
    const guardadas = JSON.parse(await fs.readFile(rutaEtags(), "utf8")) as Record<string, Guardada>;
    return new Map(Object.entries(guardadas).map(([url, x]) => [url, { etag: x.etag, cuerpo: resumir(x.cuerpo) }]));
  } catch {
    return new Map();
  }
}

const g = globalThis as unknown as { __buscandoNovedades?: Promise<Informe> };

/** Lo último que se supo de una fuente, sólo con las respuestas guardadas. */
const deMemoria = (memoria: Map<string, Guardada>, usadas?: Set<string>): Pedir => async (url) => {
  usadas?.add(url);
  const previa = memoria.get(url);
  if (!previa) throw new Error("sin respuesta guardada");
  return previa.cuerpo;
};

/** ¿Hay que volver a preguntar por esta fuente? No, si contestó hace poco y su base no cambió. */
const alDia = (f: Fuente, n: Novedad | undefined, ahora: number) =>
  !!n?.consultada && !n.error && ahora - Date.parse(n.consultada) < UN_DIA / 2 && n.base.version === f.version && n.base.commit === f.commit && n.base.revisado === f.revisado;

/**
 * Novedades de todas las fuentes: del caché si sigue fresco (ver `informeFresco`), salvo con `forzar`.
 * El cupo de GitHub no alcanza para todas de una vez: se empieza por la que lleva más tiempo sin
 * contestar y lo que falta queda para la vuelta siguiente, con lo último que se supo de cada una.
 */
export async function buscarNovedades({ forzar = false, hacerFetch }: { forzar?: boolean; hacerFetch?: typeof fetch } = {}): Promise<Informe> {
  const cache = await leerCache();
  if (!forzar && informeFresco(cache)) return cache;
  g.__buscandoNovedades ??= (async () => {
    const fuentes = (await leerFuentes()).filter((f) => !f.archivada);
    const memoria = await leerEtags();
    const limite: Limite = { hasta: cache?.limiteHasta ? Date.parse(cache.limiteHasta) : 0 };
    const pedir = crearPedidor(memoria, hacerFetch, limite);
    const antes = new Map(cache?.novedades.map((n) => [n.id, n]));
    const ahora = Date.now();
    const listas = new Map<string, Novedad>();
    const revisar = async (f: Fuente) => {
      const n = await consultar(f, pedir);
      if (!n.error) return void listas.set(f.id, { ...n, consultada: new Date().toISOString() });
      const sabido = await consultar(f, deMemoria(memoria));
      listas.set(f.id, { ...(sabido.error ? n : sabido), error: n.error, enEspera: n.enEspera, consultada: antes.get(f.id)?.consultada });
    };
    const pendientes: Fuente[] = [];
    for (const f of fuentes) {
      const n = antes.get(f.id);
      if (!forzar && alDia(f, n, ahora)) listas.set(f.id, { ...n!, como: f.como, que: f.que });
      else pendientes.push(f);
    }
    const ultima = (f: Fuente) => antes.get(f.id)?.consultada ?? "";
    pendientes.sort((a, b) => ultima(a).localeCompare(ultima(b)));
    // De a 4 para no saturar la red ni el límite de GitHub.
    for (let i = 0; i < pendientes.length; i += 4) await Promise.all(pendientes.slice(i, i + 4).map(revisar));
    // Las respuestas de direcciones que ya no se piden (cambió la base o se quitó la fuente) no se guardan más.
    const usadas = new Set<string>();
    for (const f of fuentes) await consultar(f, deMemoria(memoria, usadas));
    for (const url of memoria.keys()) if (!usadas.has(url)) memoria.delete(url);
    const informe: Informe = {
      fecha: new Date().toISOString(),
      ...(limite.hasta > Date.now() ? { limiteHasta: new Date(limite.hasta).toISOString() } : {}),
      novedades: fuentes.map((f) => listas.get(f.id)!),
    };
    await fs.mkdir(dirDatos(), { recursive: true });
    await escribirAtomico(rutaCache(), JSON.stringify(informe, null, 2));
    await escribirAtomico(rutaEtags(), JSON.stringify(Object.fromEntries(memoria)));
    return informe;
  })().finally(() => {
    g.__buscandoNovedades = undefined;
  });
  return g.__buscandoNovedades;
}

/**
 * Marca una fuente como revisada hasta hoy (y, si se dan, la versión o el commit que quedan como base).
 * Lo usa `scripts/novedades.ts --marcar` después de revisar con la skill /novedades.
 */
export async function marcarRevisada(id: string, cambios: { version?: string; commit?: string; hoy?: string }, archivo = rutaFuentes()): Promise<Fuente> {
  const j = JSON.parse(await fs.readFile(archivo, "utf8")) as { fuentes: Fuente[] };
  const f = j.fuentes.find((x) => x.id === id);
  if (!f) throw new Error(`No hay una fuente «${id}» en docs/fuentes.json`);
  f.revisado = cambios.hoy ?? new Date().toISOString().slice(0, 10);
  if (cambios.version) f.version = cambios.version.replace(/^v/i, "");
  if (cambios.commit) f.commit = cambios.commit;
  Registro.parse(j);
  await escribirAtomico(archivo, `${JSON.stringify(j, null, 2)}\n`);
  return f;
}
