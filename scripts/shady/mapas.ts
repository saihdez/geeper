/**
 * ShadyAI → Mapas de código, en el servicio de Linux. Usa Archify (github.com/tt-a1i/archify, Apache-2.0),
 * que instala y actualiza `skills-archify` (timer diario, que también rehace los mapas de
 * ~/.config/archify-mapas/repos.txt):
 *   - el mapa de un repo: `~/.local/bin/archify-mapa <ruta> --nombre <repo>` → ~/.cache/archify-mapas/<repo>/ultimo/
 *   - un diagrama que responde una pregunta: Claude Code con la skill `archify`, sólo lectura del repo, escribe en
 *     ~/.cache/archify-mapas/<repo>/diagramas/<id>/diagrama.html
 * No usa la GPU. Rutas: GET /mapas, POST /mapas/<repo>, POST /mapas/<repo>/diagramas; las páginas HTML las sirve
 * `servirPaginaMapa` (no son JSON).
 */
import { sinLecturasDeCache, tokensDeUso } from "../../src/servicios/shady/tokens";
import { anotarUso } from "../../src/servicios/uso-modelos";
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import type http from "node:http";
import os from "node:os";
import path from "node:path";
import { versionesClaude } from "../../src/servicios/claude-version";
import { CodigoRepetido, ID_DIAGRAMA, limpiarResumen, NOMBRE_REPO, PedidoDiagrama, pedidoDiagrama, resumirHallazgos, type DiagramaMapa, type Hallazgo, type EstadoMapas, type RepoMapa, type ResumenMapa, TamanoCodigo } from "../../src/servicios/shady/mapas";
import { correr } from "../../src/lib/proceso";
import { cliArchify, piezaVisor } from "../../src/servicios/shady/visor-archify";
import { PROHIBIDO_CLAUDE } from "../../src/servicios/shady/texto";
import { comoAbrir, programaClaude } from "../../src/lib/programa-windows";

const CASA = os.homedir();
export const DIR_MAPAS = () => process.env.ARCHIFY_MAPAS_DIR ?? path.join(CASA, ".cache", "archify-mapas");
const MAPA_CLI = () => process.env.ARCHIFY_MAPA ?? path.join(CASA, ".local", "bin", "archify-mapa");
const CHROME = path.join(CASA, ".local", "bin", "archify-chrome");
const LIMITE_MAPA = 15 * 60_000;
const LIMITE_DIAGRAMA = 20 * 60_000;

class ErrorMapa extends Error {}

const colaMapas = new Map<string, string>();
let mapaActivo: string | undefined;
const actualizando = (repo: string) => mapaActivo === repo || colaMapas.has(repo);
const erroresMapa = new Map<string, { texto: string; cuando: number }>();
let diagramaEnMarcha: { repo: string; id: string; proceso: ChildProcess } | null = null;
const resumenes = new Map<string, { mtime: number; resumen: ResumenMapa }>();

/** node, archify-mapa y Chromium aunque el servicio haya arrancado con un PATH corto. */
function entorno(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    PATH: [path.dirname(process.execPath), path.join(CASA, ".local", "bin"), process.env.PATH ?? ""].join(path.delimiter),
    ARCHIFY_UPDATE_CHECK_DISABLED: "1",
    ...(existsSync(CHROME) && !process.env.ARCHIFY_CHROME ? { ARCHIFY_CHROME: CHROME } : {}),
  };
}

/** Medir la copia con cambios sin publicar un mapa ni reutilizar resultados de otro turno. */
export async function comprobarCopia(raiz: string, repo: string, signal: AbortSignal): Promise<Hallazgo[]> {
  if (repo === "." || repo === ".." || !NOMBRE_REPO.test(repo)) throw new Error("Nombre de repositorio no válido.");
  const dir = mkdtempSync(path.join(os.tmpdir(), "shady-archify-"));
  try {
    // El CLI busca un informe anterior con find incluso en la primera ejecución.
    mkdirSync(path.join(dir, repo, "ultimo"), { recursive: true });
    const r = await correr(MAPA_CLI(), [raiz, "--check", "--nombre", repo], {
      cwd: raiz, env: { ...entorno(), ARCHIFY_MAPAS_DIR: dir }, timeout: LIMITE_MAPA, signal, permitirFallo: true,
    });
    signal.throwIfAborted();
    if (r.codigo !== 0) throw new Error("Archify no pudo analizar la copia de trabajo.");
    const datos = JSON.parse(readFileSync(path.join(dir, repo, "check", "findings.json"), "utf8"));
    if (!Array.isArray(datos?.diagnostics)) throw new Error("El informe de Archify está incompleto.");
    return resumirHallazgos(datos, "", Number.MAX_SAFE_INTEGER).principales;
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
}

export const archifyInstalado = () => existsSync(MAPA_CLI()) && existsSync(cliArchify());

const carpetaRepo = (repo: string) => path.join(DIR_MAPAS(), repo);
const paginaMapa = (repo: string) => path.join(carpetaRepo(repo), "ultimo", "analysis", "repo.analysis.html");
const carpetaDiagramas = (repo: string) => path.join(carpetaRepo(repo), "diagramas");

function resumenDe(repo: string): ResumenMapa | null {
  const archivo = path.join(carpetaRepo(repo), "ultimo", "analysis", "findings.json");
  let mtime: number;
  try { mtime = statSync(archivo).mtimeMs; } catch { return null; }
  const guardado = resumenes.get(repo);
  if (guardado?.mtime === mtime) return guardado.resumen;
  try {
    const resumen = resumirHallazgos(JSON.parse(readFileSync(archivo, "utf8")), new Date(mtime).toISOString());
    resumenes.set(repo, { mtime, resumen });
    return resumen;
  } catch {
    return null;
  }
}

/** El tamaño del código, que `archify-mapa` mide con `nano-tokens` al rehacer el mapa. Sin medida, no se muestra. */
function tamanoDe(repo: string): TamanoCodigo | undefined {
  const base = process.env.NANO_TOKENS_DIR ?? path.join(CASA, ".cache", "nano-tokens");
  try { return TamanoCodigo.parse(JSON.parse(readFileSync(path.join(base, repo, "ultimo.json"), "utf8"))); } catch { return undefined; }
}

/** El código repetido, que `archify-mapa` mide con `calidad-codigo` al rehacer el mapa. Sin medida, no se muestra. */
function repetidoDe(repo: string): CodigoRepetido | undefined {
  const base = process.env.CALIDAD_CODIGO_DIR ?? path.join(CASA, ".cache", "calidad-codigo");
  try { return CodigoRepetido.parse(JSON.parse(readFileSync(path.join(base, repo, "ultimo.json"), "utf8"))); } catch { return undefined; }
}

/** Todo lo que hay para arreglar o revisar (sin los informativos), lo más importante primero: para «Arreglar todo». */
function pendientesDe(repo: string): Hallazgo[] {
  const archivo = path.join(carpetaRepo(repo), "ultimo", "analysis", "findings.json");
  if (!existsSync(archivo)) throw new ErrorMapa("Este repo todavía no tiene mapa: actualízalo primero.");
  return resumirHallazgos(JSON.parse(readFileSync(archivo, "utf8")), "", Number.MAX_SAFE_INTEGER).principales;
}

function leerDiagrama(repo: string, id: string): DiagramaMapa | null {
  try {
    const d = JSON.parse(readFileSync(path.join(carpetaDiagramas(repo), id, "meta.json"), "utf8")) as DiagramaMapa;
    // Lo que trabajaba cuando se apagó el servicio ya no va a terminar.
    if (d.estado === "trabajando" && diagramaEnMarcha?.id !== id) return { ...d, estado: "error", error: "Se cortó a mitad (se apagó ShadyAI). Pídelo de nuevo." };
    return d;
  } catch {
    return null;
  }
}

function guardarDiagrama(repo: string, d: DiagramaMapa) {
  const dir = path.join(carpetaDiagramas(repo), d.id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "meta.json"), JSON.stringify(d, null, 1));
}

function diagramasDe(repo: string): DiagramaMapa[] {
  let ids: string[] = [];
  try { ids = readdirSync(carpetaDiagramas(repo)).filter((x) => ID_DIAGRAMA.test(x)); } catch { /* todavía no hay */ }
  return ids.map((id) => leerDiagrama(repo, id)).filter((d): d is DiagramaMapa => !!d).sort((a, b) => b.creado.localeCompare(a.creado)).slice(0, 20);
}

/** Los repos de ShadyAI para la corrida nocturna de `skills-archify` («nombre<TAB>ruta» por línea). */
const LISTA_REPOS = () => process.env.ARCHIFY_MAPAS_LISTA ?? path.join(CASA, ".config", "archify-mapas", "repos-shady.txt");

function publicarRepos(repos: Record<string, string>) {
  const texto = Object.entries(repos).filter(([n]) => NOMBRE_REPO.test(n)).map(([n, r]) => `${n}\t${r}`).sort().join("\n") + "\n";
  try {
    if (existsSync(LISTA_REPOS()) && readFileSync(LISTA_REPOS(), "utf8") === texto) return;
    mkdirSync(path.dirname(LISTA_REPOS()), { recursive: true });
    writeFileSync(LISTA_REPOS(), texto);
  } catch { /* sin la lista sólo se rehacen de noche los de repos.txt */ }
}

/** El último fallo, salvo que después haya salido un mapa (p. ej. en la corrida nocturna o desde la terminal). */
function errorDe(repo: string, mapa: ResumenMapa | null): string | undefined {
  const e = erroresMapa.get(repo);
  if (e && mapa && Date.parse(mapa.fecha) > e.cuando) erroresMapa.delete(repo);
  return erroresMapa.get(repo)?.texto;
}

export function estadoMapas(repos: Record<string, string>): EstadoMapas {
  publicarRepos(repos);
  const lista: RepoMapa[] = Object.keys(repos).filter((r) => NOMBRE_REPO.test(r)).map((repo) => {
    const mapa = resumenDe(repo);
    const error = errorDe(repo, mapa);
    return {
      repo,
      tamano: tamanoDe(repo),
      repetido: repetidoDe(repo),
      mapa: actualizando(repo) ? null : mapa,
      pagina: !actualizando(repo) && existsSync(paginaMapa(repo)),
      trabajando: actualizando(repo),
      ...(error ? { error } : {}),
      diagramas: diagramasDe(repo),
    };
  });
  return { instalado: archifyInstalado(), repos: lista };
}

// Guardar el HEAD que existía ANTES de copiar el código. Si cambia durante el
// análisis, el próximo sondeo verá la diferencia incluso tras reiniciar ShadyAI.
const marcaMapa = (repo: string) => path.join(carpetaRepo(repo), "revision-shady.json");

async function revision(raiz: string) {
  const r = await correr("git", ["rev-parse", "--verify", "HEAD"], { cwd: raiz, permitirFallo: true, timeout: 5000, signal: null }).catch(() => null);
  return r?.codigo === 0 ? r.stdout.trim() : undefined;
}

function vigente(repo: string, raiz: string, commit: string) {
  try {
    const marca = JSON.parse(readFileSync(marcaMapa(repo), "utf8"));
    return marca.raiz === raiz && marca.commit === commit && !!resumenDe(repo) && existsSync(paginaMapa(repo));
  } catch { return false; }
}

export async function revisarMapas(repos: Record<string, string>) {
  if (!archifyInstalado()) return;
  for (const [repo, raiz] of Object.entries(repos)) {
    if (!NOMBRE_REPO.test(repo) || actualizando(repo)) continue;
    const fallo = erroresMapa.get(repo);
    if (fallo && Date.now() - fallo.cuando < 300_000) continue;
    const commit = await revision(raiz);
    if (commit && !actualizando(repo) && !vigente(repo, raiz, commit)) encolarMapa(repo, raiz);
  }
}

/** Recupera integraciones externas y análisis interrumpidos aunque la pantalla esté cerrada. */
export function vigilarMapas(disponibles: () => Promise<Record<string, string>>) {
  let revisando = false;
  const revisar = async () => {
    if (revisando || !archifyInstalado()) return;
    revisando = true;
    try { await revisarMapas(await disponibles()); }
    catch (e) { console.warn("[shady] No pude comprobar los mapas", e); }
    finally { revisando = false; }
  };
  void revisar();
  setInterval(revisar, 60_000).unref();
}

/** Una integración puede llegar después de tomar la copia que Archify está leyendo.
 * En ese caso hacemos otra pasada. Las integraciones que esperan se agrupan por repo. */
export function actualizarMapaTrasIntegrar(repo: string, raiz: string) {
  if (archifyInstalado() && NOMBRE_REPO.test(repo)) encolarMapa(repo, raiz);
}

function encolarMapa(repo: string, raiz: string) {
  erroresMapa.delete(repo);
  colaMapas.set(repo, raiz);
  siguienteMapa();
}

function siguienteMapa() {
  if (mapaActivo) return;
  const siguiente = colaMapas.entries().next().value;
  if (!siguiente) return;
  const [repo, raiz] = siguiente;
  colaMapas.delete(repo);
  mapaActivo = repo;
  void ejecutarMapa(repo, raiz).catch((e: unknown) => {
    erroresMapa.set(repo, { texto: e instanceof Error ? e.message : "No se pudo hacer el mapa.", cuando: Date.now() });
  }).finally(() => {
    mapaActivo = undefined;
    siguienteMapa();
  });
}

async function ejecutarMapa(repo: string, raiz: string): Promise<void> {
  const commit = await revision(raiz);
  await new Promise<void>((resolve, reject) => {
    const p = spawn(MAPA_CLI(), [raiz, "--nombre", repo], { env: entorno(), stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr?.on("data", (c: Buffer) => { err = (err + c.toString()).slice(-1500); });
    const reloj = setTimeout(() => p.kill("SIGTERM"), LIMITE_MAPA);
    p.on("error", (e) => { clearTimeout(reloj); reject(e); });
    p.on("close", (codigo) => {
      clearTimeout(reloj);
      if (codigo !== 0) return reject(new Error(err.trim().split("\n").at(-1) || "No se pudo hacer el mapa."));
      resumenes.delete(repo);
      erroresMapa.delete(repo);
      resolve();
    });
  });
  if (commit && resumenDe(repo) && existsSync(paginaMapa(repo))) {
    writeFileSync(marcaMapa(repo), JSON.stringify({ raiz, commit }));
  }
}

function pedirDiagrama(repo: string, raiz: string, cuerpo: unknown): DiagramaMapa {
  if (diagramaEnMarcha) throw new ErrorMapa("Ya se está haciendo otro diagrama; espera a que termine.");
  const { pregunta, idioma } = PedidoDiagrama.parse(cuerpo);
  const id = randomBytes(6).toString("hex");
  const carpeta = path.join(carpetaDiagramas(repo), id);
  const d: DiagramaMapa = { id, pregunta, estado: "trabajando", creado: new Date().toISOString() };
  guardarDiagrama(repo, d);
  const cli = cliArchify();
  const args = [
    "-p", pedidoDiagrama({ pregunta, idioma, repo, raiz, carpeta, cli }),
    "--output-format", "json", "--model", "sonnet", "--permission-mode", "default", "--add-dir", carpeta,
    // Sólo lectura del repo; escribir, únicamente en su carpeta (`//` = ruta absoluta en las reglas de Claude Code).
    "--allowedTools", "Read", "Glob", "Grep", "Skill", `Write(/${carpeta}/**)`, `Edit(/${carpeta}/**)`, `Bash(node ${cli}:*)`, "Bash(ls:*)",
    "--disallowedTools", ...PROHIBIDO_CLAUDE,
  ];
  const abrir = comoAbrir(programaClaude(), args, entorno());
  const p = spawn(abrir.cmd, abrir.args, { cwd: raiz, env: { ...abrir.env, ...versionesClaude() }, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  diagramaEnMarcha = { repo, id, proceso: p };
  let salida = "";
  let err = "";
  p.stdout?.on("data", (c: Buffer) => { salida = (salida + c.toString()).slice(-200_000); });
  p.stderr?.on("data", (c: Buffer) => { err = (err + c.toString()).slice(-1500); });
  const reloj = setTimeout(() => p.kill("SIGTERM"), LIMITE_DIAGRAMA);
  const terminar = (fallo?: string) => {
    clearTimeout(reloj);
    diagramaEnMarcha = null;
    let resumen: string | undefined;
    try {
      const r = JSON.parse(salida) as { result?: string; is_error?: boolean; usage?: unknown };
      const tokens = tokensDeUso(r.usage, true);
      anotarUso("claude", "sonnet", { tokens: tokens && sinLecturasDeCache(tokens), fallo: r.is_error });
      resumen = r.result ? limpiarResumen(r.result) : undefined;
      if (r.is_error && !fallo) fallo = resumen || "Claude Code no pudo terminar.";
    } catch { /* sin JSON: se mira si quedó la página */ }
    const hay = existsSync(path.join(carpeta, "diagrama.html"));
    guardarDiagrama(repo, {
      ...d, terminado: new Date().toISOString(), estado: hay && !fallo ? "listo" : "error",
      ...(resumen ? { resumen } : {}),
      ...(!hay || fallo ? { error: fallo ?? (err.trim().split("\n").slice(-2).join(" ") || "No quedó el diagrama.") } : {}),
    });
  };
  p.on("close", (codigo) => terminar(codigo === 0 ? undefined : `Claude Code terminó con código ${codigo}.`));
  p.on("error", (e) => terminar(e.message.includes("ENOENT") ? "No encuentro Claude Code en esta computadora." : e.message));
  return d;
}

/** Atiende /mapas…; devuelve null si la ruta no es de aquí. */
export async function atenderMapas(metodo: string, partes: string[], repos: Record<string, string>, leerCuerpo: () => Promise<unknown>): Promise<[number, unknown] | null> {
  if (partes[0] !== "mapas") return null;
  try {
    if (metodo === "GET" && partes.length === 1) return [200, estadoMapas(repos)];
    const repo = partes[1] ?? "";
    const raiz = NOMBRE_REPO.test(repo) && Object.hasOwn(repos, repo) ? repos[repo] : undefined;
    if (!raiz) return [404, { error: "No conozco ese repo." }];
    if (!archifyInstalado()) return [409, { error: "Falta Archify en Linux: corre «skills-archify» una vez." }];
    if (metodo === "POST" && partes.length === 2) {
      if (!actualizando(repo)) encolarMapa(repo, raiz);
      return [202, estadoMapas(repos)];
    }
    if (partes[2] === "pendientes" && actualizando(repo)) return [409, { error: "El mapa se está actualizando." }];
    if (metodo === "GET" && partes.length === 3 && partes[2] === "pendientes") return [200, { pendientes: pendientesDe(repo) }];
    if (metodo === "POST" && partes.length === 3 && partes[2] === "diagramas") return [202, pedirDiagrama(repo, raiz, await leerCuerpo())];
    return [404, { error: "No existe." }];
  } catch (e) {
    if (e instanceof ErrorMapa) return [409, { error: e.message }];
    throw e;
  }
}

/** GET /visor-archify/<pieza>. true si la ruta era de aquí. */
export function servirVisorArchify(req: http.IncomingMessage, res: http.ServerResponse): boolean {
  const partes = new URL(req.url ?? "/", "http://x").pathname.split("/").filter(Boolean);
  if (req.method !== "GET" || partes[0] !== "visor-archify" || partes.length !== 2) return false;
  const pieza = piezaVisor(partes[1]!);
  if (!pieza) {
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "No encuentro el visor 3D de Archify." }));
    return true;
  }
  res.writeHead(200, { "content-type": pieza.tipo, "content-length": statSync(pieza.archivo).size, "cache-control": "no-store" });
  createReadStream(pieza.archivo).pipe(res);
  return true;
}

/** GET /mapas/<repo>/pagina y /mapas/<repo>/diagramas/<id>/pagina: el HTML tal cual. true si la ruta era de aquí. */
export function servirPaginaMapa(req: http.IncomingMessage, res: http.ServerResponse, repos: Record<string, string>): boolean {
  if (req.method !== "GET") return false;
  const partes = new URL(req.url ?? "/", "http://x").pathname.split("/").filter(Boolean);
  if (partes[0] !== "mapas" || partes.at(-1) !== "pagina") return false;
  const repo = partes[1] ?? "";
  let archivo: string | null = null;
  if (NOMBRE_REPO.test(repo) && Object.hasOwn(repos, repo)) {
    if (partes.length === 3) archivo = paginaMapa(repo);
    else if (partes.length === 5 && partes[2] === "diagramas" && ID_DIAGRAMA.test(partes[3] ?? "")) archivo = path.join(carpetaDiagramas(repo), partes[3]!, "diagrama.html");
  }
  if (!archivo || !existsSync(archivo)) {
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "Todavía no hay esa página." }));
    return true;
  }
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-length": statSync(archivo).size, "cache-control": "no-store" });
  createReadStream(archivo).pipe(res);
  return true;
}
