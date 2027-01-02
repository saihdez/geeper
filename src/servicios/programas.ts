/**
 * «Programas»: Geeper maneja otros programas (Blender, ComfyUI, Kdenlive, GIMP, n8n…) con los CLIs de
 * CLI-Anything. Las reglas están en programas-texto.ts; aquí, lo que toca el disco y los procesos.
 *
 * CLI-Hub vive en su propio entorno de Python, `<herramientas>/venvs/cli-anything` (en esta PC,
 * ~/dev/video-tools/venvs/cli-anything, el mismo que usa Claude Code). Cada CLI que instala queda en la
 * carpeta de comandos de ese entorno, y Geeper sólo corre comandos que estén ahí. Sin telemetría:
 * CLI-Hub manda datos de uso salvo que `CLI_HUB_NO_ANALYTICS=1`.
 */
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { appCraft, APPS_CRAFT, paginaRelease, type AppCraft } from "@/lib/craft-web";
import { cliEscritorio, ESCRITORIO_CRAFT, instalacionEscritorio, instalarEscritorio, prepararDatos } from "@/lib/craft-escritorio";
import { otrasOpciones } from "@/lib/conocimiento";
import { MODELO_GANCHOS } from "./ganchos";
import type { EstadoInstalacion } from "@/lib/instalar-craft";
import { estadoInstalacion, iniciarInstalacion } from "@/lib/instalar-photocraft";
import { estadoInstalacionVectorcraft, iniciarInstalacionVectorcraft } from "@/lib/instalar-vectorcraft";
import { pedirJson } from "./llm-local";
import { exe, SISTEMA } from "@/lib/plataforma";
import { correr, type Registro } from "@/lib/proceso";
import {
  ArgsOrden, argsPipSinGit, ComandoCli, elegirComandos, instalablePorGeeper, leerComandosApp, limpiarPropuesta, motivoFallo, NombrePrograma, PropuestaOrden,
  promptOrden, subcomandosDeAyuda, type ComandoApp, type ProgramaCatalogo,
} from "@/lib/programas-texto";
import { dirDatos, ESTUDIO, PHOTOCRAFT_CLI, RAIZ_REPO, UV, VECTORCRAFT_CLI } from "@/lib/rutas";

export const VENV_PROGRAMAS = process.env.GEEPER_CLI_HUB_VENV ?? path.join(ESTUDIO, "venvs", "cli-anything");
const BIN = path.join(VENV_PROGRAMAS, SISTEMA === "windows" ? "Scripts" : "bin");
const CLI_HUB = path.join(BIN, exe("cli-hub"));
/** Copia del repo de CLI-Anything (en esta PC la dejó Claude Code): de ahí salen las ayudas sin red. */
const REPO_LOCAL = process.env.GEEPER_CLI_ANYTHING_REPO ?? path.join(os.homedir(), "dev", "CLI-Anything");
const AYUDAS = path.join(VENV_PROGRAMAS, "geeper-ayudas");

/** Variables para cli-hub y sus CLIs: sin telemetría y con los comandos del entorno primero. */
function entorno(): Record<string, string> {
  return {
    CLI_HUB_NO_ANALYTICS: "1",
    PYTHONIOENCODING: "utf-8",
    PATH: `${BIN}${path.delimiter}${process.env.PATH ?? ""}`,
  };
}

export const hubListo = () => existsSync(CLI_HUB);

/** La carpeta donde corren las órdenes de un programa (ahí deja lo que crea). */
export const carpetaPrograma = (nombre: string) => path.join(dirDatos(), "programas", NombrePrograma.parse(nombre));

/** Ruta del comando de un CLI instalado, o null. Sólo comandos de la carpeta del entorno de CLI-Hub. */
export function rutaComando(comando: string): string | null {
  const r = path.join(BIN, exe(ComandoCli.parse(comando)));
  return existsSync(r) ? r : null;
}

/** Programas que trae Geeper (en py/programas/<nombre>), aunque no estén en el catálogo de CLI-Hub. */
const DE_GEEPER_PROPIOS: ProgramaCatalogo[] = [
  {
    name: "lmstudio",
    display_name: "LM Studio",
    description: "Modelos de IA de texto en esta computadora: ver, cargar, cambiar y bajar modelos, y hacerles preguntas.",
    requires: "LM Studio instalado (lmstudio.ai) y abierto al menos una vez.",
    homepage: "https://lmstudio.ai",
    install_cmd: "pip install py/programas/lmstudio",
    entry_point: "cli-anything-lmstudio",
    category: "ai",
    _source: "geeper",
  },
];
const carpetaPropia = (nombre: string) => path.join(RAIZ_REPO, "py", "programas", NombrePrograma.parse(nombre));

/**
 * Las apps de Media (Craft de storytold) también son programas: cada una trae en su versión de escritorio un
 * comando `<app>-cli` (abrir, correr las órdenes del menú, exportar) que Geeper instala y maneja igual. Las que
 * todavía no lo publican (nocturnas y compiladas: LoopCraft, StencilCraft, FontCraft) quedan fuera.
 */
const DE_MEDIA: ProgramaCatalogo[] = APPS_CRAFT.filter((a) => !a.nocturna && !a.compilar).map((a) => ({
  name: a.app,
  display_name: a.nombre,
  description: a.comoA ? `${a.que} Como ${a.comoA}.` : a.que,
  requires: `La versión de escritorio de ${a.nombre}: Geeper la baja de su página oficial (de 100 a 300 MB) la primera vez.`,
  homepage: paginaRelease(a),
  entry_point: `${a.app}-cli`,
  category: "media",
  _source: "craft",
}));

/** El catálogo de CLI-Hub más los programas de Geeper y de Media (si CLI-Hub tiene uno igual, manda el nuestro). */
const conPropios = (lista: ProgramaCatalogo[]) => {
  const nuestros = [...DE_GEEPER_PROPIOS, ...DE_MEDIA];
  return [...nuestros, ...lista.filter((p) => !nuestros.some((g) => g.name === p.name))];
};

const appDe = (nombre: string): AppCraft | null => appCraft(nombre) ?? APPS_CRAFT.find((a) => a.app === nombre) ?? null;

/** El comando de una app de Media: PhotoCraft y VectorCraft tienen su carpeta de siempre; las demás, la de escritorio. */
function cliDeMedia(app: string): string {
  if (app === "photocraft") return PHOTOCRAFT_CLI;
  if (app === "vectorcraft") return VECTORCRAFT_CLI;
  return cliEscritorio(app);
}

/** Ruta del comando de un programa instalado, o null (los de CLI-Hub, en su entorno; los de Media, en su carpeta). */
export function rutaDe(p: Pick<ProgramaCatalogo, "name" | "entry_point" | "_source">): string | null {
  if (p._source === "craft") {
    const r = cliDeMedia(p.name);
    return existsSync(r) ? r : null;
  }
  return p.entry_point && ComandoCli.safeParse(p.entry_point).success ? rutaComando(p.entry_point) : null;
}

let cache: { cuando: number; lista: ProgramaCatalogo[] } | null = null;

/** El catálogo de CLI-Hub (se renueva cada 10 min; cli-hub guarda su propia copia por si no hay red). */
export async function catalogo(): Promise<ProgramaCatalogo[]> {
  if (cache && Date.now() - cache.cuando < 10 * 60_000) return [...cache.lista, ...(await hechosAMano(cache.lista))];
  let lista: ProgramaCatalogo[];
  try {
    const r = await correr(CLI_HUB, ["list", "--json", "--source", "all"], { env: entorno(), timeout: 60_000, signal: null });
    lista = conPropios((JSON.parse(r.stdout) as ProgramaCatalogo[]).filter((p) => NombrePrograma.safeParse(p.name).success));
  } catch (e) {
    // Sin red o cli-hub roto: el último catálogo que se leyó sirve; si nunca se leyó, el error sigue.
    if (!cache) throw e;
    return [...cache.lista, ...(await hechosAMano(cache.lista))];
  }
  cache = { cuando: Date.now(), lista };
  return [...lista, ...(await hechosAMano(lista))];
}

/**
 * Los CLIs instalados en el entorno que no están en el catálogo: los que la persona hizo con Claude
 * (`/cli-anything:cli-anything <repo>` y luego `pip install -e` en este entorno).
 */
async function hechosAMano(lista: ProgramaCatalogo[]): Promise<ProgramaCatalogo[]> {
  const conocidos = new Set(lista.map((p) => p.entry_point));
  const nombres = new Set(lista.map((p) => p.name));
  const archivos = await fs.readdir(BIN).catch(() => [] as string[]);
  return archivos
    .map((f) => f.replace(/\.exe$/i, ""))
    .filter((f) => /^cli-anything-[a-z0-9][a-z0-9_-]*$/.test(f) && !conocidos.has(f))
    .map((f) => f.slice("cli-anything-".length))
    .filter((n) => NombrePrograma.safeParse(n).success && !nombres.has(n))
    .map((n) => ({ name: n, display_name: n, entry_point: `cli-anything-${n}`, description: "Hecho con Claude en esta computadora.", category: "propio", _source: "local" }));
}

/** Con qué pip se instala un CLI hecho con Claude, para que Geeper lo vea. */
export const PIP_PROGRAMAS = path.join(BIN, exe("pip"));

export async function programa(nombre: string): Promise<ProgramaCatalogo> {
  const p = (await catalogo()).find((x) => x.name === nombre);
  if (!p) throw new Error(`«${nombre}» no está en el catálogo de programas.`);
  return p;
}

export interface FilaPrograma extends ProgramaCatalogo {
  instalado: boolean;
  /** Geeper lo puede instalar solo (va por pip). */
  instalable: boolean;
}

export async function listaProgramas(): Promise<FilaPrograma[]> {
  return (await catalogo()).map((p) => {
    const instalado = !!rutaDe(p);
    // Una app de Media se instala sola sólo donde storytold publica su versión de escritorio (Windows, Linux x64).
    return { ...p, instalado, instalable: p._source === "craft" ? instalado || ESCRITORIO_CRAFT : instalablePorGeeper(p) };
  });
}

/** Instala CLI-Hub en su entorno (una vez; unos 30 MB). */
export async function prepararHub(log: Registro, signal?: AbortSignal): Promise<void> {
  if (hubListo()) return;
  await fs.mkdir(path.dirname(VENV_PROGRAMAS), { recursive: true });
  await correr(UV, ["venv", "--seed", "--python", "3.12", VENV_PROGRAMAS], { log, signal, timeout: 15 * 60_000 });
  const python = path.join(BIN, exe("python"));
  await correr(python, ["-m", "pip", "install", "--disable-pip-version-check", "cli-anything-hub"], { log, signal, env: entorno(), timeout: 15 * 60_000 });
  cache = null;
}

/**
 * Instala el CLI de un programa con el pip del entorno de CLI-Hub. No usa `cli-hub install`: ése pasa
 * `git+https://…` a pip y falla donde no hay Git (Windows recién instalado). Geeper baja el .zip del
 * repo en su lugar (argsPipSinGit). Los programas propios se instalan desde una copia en una carpeta
 * temporal, porque la carpeta de la app puede ser de sólo lectura y pip escribe al construir.
 */
export async function instalarPrograma(nombre: string, log: Registro, signal?: AbortSignal): Promise<void> {
  const app = DE_MEDIA.some((m) => m.name === nombre) ? appDe(nombre) : null;
  if (app) return instalarDeMedia(app, log, signal);
  if (!hubListo()) await prepararHub(log, signal);
  const p = await programa(nombre);
  if (!instalablePorGeeper(p)) throw new Error(`${p.display_name ?? p.name} no se instala con pip; instálalo a mano: ${p.install_cmd ?? ""}`);
  let temporal: string | null = null;
  try {
    let args: string[];
    if (p._source === "geeper") {
      temporal = await fs.mkdtemp(path.join(os.tmpdir(), `geeper-${p.name}-`));
      const copia = path.join(temporal, p.name);
      await fs.cp(carpetaPropia(p.name), copia, { recursive: true, filter: (f) => !/__pycache__|\.egg-info|[\\/]build$/.test(f) });
      args = [copia];
    } else {
      args = argsPipSinGit(p.install_cmd ?? "");
    }
    const python = path.join(BIN, exe("python"));
    const r = await correr(python, ["-m", "pip", "install", "--disable-pip-version-check", ...args], {
      log, signal, env: entorno(), timeout: 30 * 60_000, permitirFallo: true,
    });
    if (r.codigo !== 0 || !rutaComando(p.entry_point ?? "")) {
      const red = /ConnectionError|Max retries|getaddrinfo|Name or service not known|HTTP error 404/i.test(r.stderr) ? " No se pudo bajar: revisa la conexión a internet." : "";
      throw new Error(`No se instaló ${p.display_name ?? p.name}.${red}\n${(r.stderr || r.stdout).trim().split("\n").slice(-8).join("\n")}`);
    }
  } finally {
    if (temporal) await fs.rm(temporal, { recursive: true, force: true }).catch(() => {});
  }
}

/** Instala la versión de escritorio de una app de Media (con su comando) y espera a que termine. */
async function instalarDeMedia(a: AppCraft, log: Registro, signal?: AbortSignal): Promise<void> {
  if (existsSync(cliDeMedia(a.app))) return;
  if (!ESCRITORIO_CRAFT) throw new Error(`${a.nombre} no publica su versión de escritorio para este sistema: instálala desde su página.`);
  const iniciar = a.app === "photocraft" ? iniciarInstalacion : a.app === "vectorcraft" ? iniciarInstalacionVectorcraft : () => instalarEscritorio(a);
  const estado = a.app === "photocraft" ? estadoInstalacion : a.app === "vectorcraft" ? estadoInstalacionVectorcraft : () => instalacionEscritorio(a);
  let e: EstadoInstalacion | null = iniciar();
  let ultimo = "";
  while (e && e.fase !== "lista" && e.fase !== "error") {
    if (signal?.aborted) throw new Error("Se canceló la instalación.");
    if (e.detalle !== ultimo) log(`${a.nombre}: ${(ultimo = e.detalle)}`);
    await new Promise((r) => setTimeout(r, 1000));
    e = estado();
  }
  if (e?.fase === "error") throw new Error(`No se instaló ${a.nombre}. ${e.detalle}`);
  if (!existsSync(cliDeMedia(a.app))) throw new Error(`Se instaló ${a.nombre}, pero no encuentro su comando ${a.app}-cli.`);
}

const comandosCache = new Map<string, { mtime: number; lista: ComandoApp[] }>();

/** Las órdenes de una app de Media (`<app>-cli commands`), guardadas mientras no cambie el programa. */
async function comandosDeApp(comando: string): Promise<ComandoApp[]> {
  const mtime = (await fs.stat(comando)).mtimeMs;
  const guardado = comandosCache.get(comando);
  if (guardado?.mtime === mtime) return guardado.lista;
  const r = await correr(comando, ["commands"], { timeout: 60_000, permitirFallo: true, signal: null });
  const lista = r.codigo === 0 ? leerComandosApp(r.stdout) : [];
  comandosCache.set(comando, { mtime, lista });
  return lista;
}

/** Subcomandos que no sirven para un pedido (servidores, pruebas de velocidad, instalar en otras apps). */
const SIN_AYUDA = new Set(["mcp", "serve", "help", "bench", "perf", "setup", "uninstall", "dev"]);

/**
 * Órdenes que sólo miran cómo está configurada una app, para que la IA use los nombres reales (los
 * modelos de Craft Anything se llaman «gpt-oss local (agente)», no «local»).
 */
const ESTADO_MEDIA: Record<string, string[][]> = {
  "craft-anything": [["ai", "list"]],
};

/**
 * La ayuda de una app de Media: la del comando y sus subcomandos, más las órdenes de su menú que tienen que
 * ver con el pedido (la lista entera no cabe: en VectorCraft son más de 800 KB).
 */
async function ayudaDeMedia(p: ProgramaCatalogo, comando: string, pedido: string): Promise<string> {
  const correrAyuda = async (args: string[]) => {
    const r = await correr(comando, args, { env: entornoDe(p), timeout: 60_000, permitirFallo: true, signal: null });
    return `$ ${p.entry_point} ${args.join(" ")}\n${(r.stdout || r.stderr).trim()}`;
  };
  const raiz = await correrAyuda(["--help"]);
  const subs = subcomandosDeAyuda(raiz.replace(/\r/g, "")).filter((s) => !SIN_AYUDA.has(s)).slice(0, 8);
  const estado = await Promise.all((ESTADO_MEDIA[p.name] ?? []).map(correrAyuda));
  const partes = [raiz, ...(await Promise.all(subs.map((s) => correrAyuda([s, "--help"]))))].map((t) => (t.length > 3500 ? `${t.slice(0, 3500)}\n[…]` : t));
  // Va segundo, para que no lo corte el límite de largo.
  if (estado.length) partes.splice(1, 0, `Cómo está configurado ahora (usa estos nombres exactos):\n${estado.join("\n\n").slice(0, 3000)}`);
  const lista = await comandosDeApp(comando);
  if (lista.length) {
    const elegidas = elegirComandos(lista, pedido, 25);
    partes.push(
      `Órdenes del programa que tienen que ver con el pedido (de ${lista.length}; \`${p.entry_point} commands\` las lista todas):\n` +
        elegidas.map((c) => `- ${c.id}: ${c.texto.slice(0, 600)}`).join("\n"),
    );
  }
  const texto = partes.join("\n\n").replace(/\r/g, "");
  return texto.length > 16_000 ? `${texto.slice(0, 16_000)}\n[…recortado]` : texto;
}

/** Variables con que corre un programa: Craft Anything guarda su configuración en una carpeta fija. */
function entornoDe(p: Pick<ProgramaCatalogo, "name" | "_source">): Record<string, string> {
  return p._source === "craft" ? { PYTHONIOENCODING: "utf-8", ...prepararDatos(p.name) } : entorno();
}

/**
 * La ayuda que lee la IA: el SKILL.md del programa (copia local del repo, o el del repo en GitHub, que
 * se guarda) y la ayuda del comando. Recortada para que entre en el contexto del modelo local.
 */
export async function ayudaPrograma(p: ProgramaCatalogo, pedido = ""): Promise<string> {
  const comando = rutaDe(p);
  if (!comando) throw new Error(`${p.display_name ?? p.name} no está instalado.`);
  if (p._source === "craft") return ayudaDeMedia(p, comando, pedido);
  // Primero la ayuda del propio comando (manda: es la versión instalada), luego la de cada subcomando.
  const ayuda = async (args: string[]) => {
    const r = await correr(comando, [...args, "--help"], { env: entorno(), timeout: 60_000, permitirFallo: true, signal: null });
    return `$ ${p.entry_point} ${[...args, "--help"].join(" ")}\n${(r.stdout || r.stderr).trim()}`;
  };
  const raiz = await ayuda([]);
  const subcomandos = subcomandosDeAyuda(raiz).slice(0, 20);
  const partes = [raiz, ...(await Promise.all(subcomandos.map((s) => ayuda([s]))))];

  const guardada = path.join(AYUDAS, `${p.name}.md`);
  // Los propios traen su guía en la app (manda sobre una copia guardada vieja).
  let skill = p._source === "geeper" ? await fs.readFile(path.join(carpetaPropia(p.name), "SKILL.md"), "utf8").catch(() => "") : "";
  if (!skill) skill = await fs.readFile(guardada, "utf8").catch(() => "");
  // El catálogo no siempre trae `skill_md`: la carpeta de skills del repo sigue el nombre del comando.
  const rel = p.skill_md ?? `skills/${p.entry_point}/SKILL.md`;
  if (!skill && !/^https?:/.test(rel) && !rel.includes("..")) {
    skill = await fs.readFile(path.join(REPO_LOCAL, rel), "utf8").catch(() => "");
  }
  if (!skill && p._source !== "local" && p._source !== "geeper") {
    const url = /^https:\/\//.test(rel) ? rel : `https://raw.githubusercontent.com/HKUDS/CLI-Anything/main/${rel}`;
    skill = await fetch(url, { signal: AbortSignal.timeout(20_000) }).then((r) => (r.ok ? r.text() : "")).catch(() => "");
  }
  if (skill) {
    await fs.mkdir(AYUDAS, { recursive: true });
    await fs.writeFile(guardada, skill).catch(() => {});
    partes.push(`Guía del programa:\n${skill.replace(/^---[\s\S]*?---\s*/, "")}`);
  }
  const texto = partes.join("\n\n");
  return texto.length > 16_000 ? `${texto.slice(0, 16_000)}\n[…recortado]` : texto;
}

/** La IA local arma la orden (sólo cuando la persona lo pide: carga la tarjeta gráfica). */
export async function proponerOrden(nombre: string, pedido: string): Promise<PropuestaOrden & { comando: string }> {
  const p = await programa(nombre);
  const ayuda = await ayudaPrograma(p, pedido);
  const carpeta = carpetaPrograma(p.name);
  await fs.mkdir(carpeta, { recursive: true });
  const r = await pedirJson(MODELO_GANCHOS, promptOrden({ programa: p.display_name ?? p.name, comando: p.entry_point!, ayuda, pedido, carpeta, alternativas: otrasOpciones(pedido) }), PropuestaOrden, {
    tarea: "programas: orden",
    eleccion: "programas",
    nube: "pensar",
    temperatura: 0.1,
    timeoutMs: 180_000,
  });
  // `--json` va delante sólo si es opción del comando raíz (su ayuda es la primera parte).
  const raiz = ayuda.split("\n\n$ ")[0] ?? "";
  return { ...limpiarPropuesta(r.datos, /^\s+--json\b/m.test(raiz)), comando: p.entry_point! };
}

export interface ResultadoOrden {
  codigo: number;
  salida: string;
  errores: string;
  /** Archivos que la orden creó o cambió en la carpeta del programa (relativos a ella). */
  archivos: string[];
}

async function fotoCarpeta(dir: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const entradas = await fs.readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []);
  for (const e of entradas) {
    if (!e.isFile()) continue;
    const ruta = path.join(e.parentPath, e.name);
    const st = await fs.stat(ruta).catch(() => null);
    if (st) out.set(path.relative(dir, ruta), `${st.mtimeMs}:${st.size}`);
  }
  return out;
}

/** Corre una orden ya confirmada por la persona: el comando del entorno, sin shell, en su carpeta. */
export async function correrOrden(nombre: string, argsPedidos: unknown, op: { log: Registro; signal?: AbortSignal }): Promise<ResultadoOrden> {
  const p = await programa(nombre);
  const args = ArgsOrden.parse(argsPedidos);
  const comando = rutaDe(p);
  if (!comando) throw new Error(`${p.display_name ?? p.name} no está instalado.`);
  const carpeta = carpetaPrograma(p.name);
  await fs.mkdir(carpeta, { recursive: true });
  const antes = await fotoCarpeta(carpeta);
  const r = await correr(comando, args, { cwd: carpeta, env: entornoDe(p), log: op.log, signal: op.signal, timeout: 60 * 60_000, permitirFallo: true });
  const despues = await fotoCarpeta(carpeta);
  const archivos = [...despues].filter(([f, t]) => antes.get(f) !== t).map(([f]) => f).slice(0, 50);
  const cola = (s: string, n: number) => (s.length > n ? `[…]\n${s.slice(-n)}` : s);
  const res = { codigo: r.codigo, salida: cola(r.stdout.trim(), 20_000), errores: cola(r.stderr.trim(), 4_000), archivos };
  if (r.codigo !== 0) {
    const e = new Error(`${p.display_name ?? p.name} no pudo hacerlo (código ${r.codigo}).\n${motivoFallo(r.stderr || r.stdout)}`);
    throw Object.assign(e, { resultado: res });
  }
  return res;
}

/** Ruta de un archivo de la carpeta de un programa, sin salir de ella. */
export async function archivoDePrograma(nombre: string, relativo: string): Promise<string> {
  const base = await fs.realpath(carpetaPrograma(nombre));
  // realpath: un enlace que dejó el programa dentro de su carpeta no puede apuntar afuera.
  const ruta = await fs.realpath(path.resolve(base, relativo));
  if (!ruta.startsWith(base + path.sep)) throw new Error("Ese archivo no es de este programa.");
  return ruta;
}
