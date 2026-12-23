/**
 * Apps Craft que no tienen versión web (AniCraft, Craft Anything y las nocturnas LoopCraft y StencilCraft): en Windows y Linux se instala su programa de
 * escritorio oficial (zip portable o tarball, verificado con SHA256SUMS.txt, con el mismo instalador que
 * PhotoCraft) en <herramientas>/<app>-escritorio y Geeper lo abre en su propia ventana. En macOS sólo
 * publican un .dmg (hay que arrastrarlo a Aplicaciones): ahí queda el enlace de descarga.
 */
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { readlink } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { crearCompilador, puedeCompilar } from "./compilar-craft";
import { APPS_CRAFT, repoDe, type AppCraft } from "./craft-web";
import { apuntar, carpetaRaiz, crearInstalador, type EstadoInstalacion } from "./instalar-craft";
import { compararVersiones } from "./novedades";
import { archivoCraft, cliCraft, exe, SISTEMA } from "./plataforma";
import { correr } from "./proceso";
import { dirDatos, ESTUDIO } from "./rutas";
import { abrirPrograma, entornoCompatible, type Apertura, type Donde } from "./ventana-integrada";

/** Este sistema puede instalar y abrir los programas de escritorio de Craft. */
export const ESCRITORIO_CRAFT = SISTEMA === "windows" || (SISTEMA === "linux" && process.arch === "x64");

export const appEscritorio = (app: string): AppCraft | null => APPS_CRAFT.find((a) => a.app === app && a.soloEscritorio) ?? null;

const dirApp = (app: string) => path.join(ESTUDIO, `${app}-escritorio`);
const sinCli = (app: string) => APPS_CRAFT.some((a) => a.app === app && (a.nocturna || a.compilar));
/**
 * Las nocturnas y las compiladas no traen `<app>-cli`: el programa queda suelto en la raíz de `actual` (en
 * Linux, las nocturnas traen un lanzador que también responde a `--version`). Ese ocupa el lugar del CLI.
 */
const cli = (app: string) => (sinCli(app) ? path.join(dirApp(app), "actual", exe(app)) : cliCraft(dirApp(app), `${app}-cli`));

/** El archivo de una compilación nocturna para este sistema (macOS no llega aquí: ahí sólo se descarga). */
export function archivoNocturna(app: string, version: string, sistema: typeof SISTEMA = SISTEMA): { archivo: string; extraer: "tar" | "zip" } {
  return sistema === "windows"
    ? { archivo: `${app}-${version}-windows-x86_64-nightly.zip`, extraer: "zip" }
    : { archivo: `${app}-${version}-linux-x86_64-nightly.tar.gz`, extraer: "tar" };
}
/** El comando `<app>-cli` de la versión de escritorio de una app Craft (exista o no). */
export const cliEscritorio = cli;
/** El programa con ventana: al lado del CLI (Windows: raíz del zip; Linux: bin/). */
export const programa = (app: string) => path.join(path.dirname(cli(app)), exe(app));

/** Versión instalada («anicraft-cli 0.2.1») o null. */
export async function versionEscritorio(app: string): Promise<string | null> {
  if (!ESCRITORIO_CRAFT || !existsSync(cli(app))) return null;
  const compilada = APPS_CRAFT.find((a) => a.app === app && a.compilar);
  // Una compilada no tiene `--version`: su versión es la carpeta a la que apunta `actual`.
  if (compilada) {
    const v = await readlink(path.join(dirApp(app), "actual")).then((d) => path.basename(d), () => null);
    return v ? `${compilada.nombre} ${v}` : null;
  }
  const r = await correr(cli(app), ["--version"], { permitirFallo: true, timeout: 20_000 }).catch(() => null);
  return r?.codigo === 0 ? r.stdout.trim().split("\n")[0]! : null;
}

interface Instalacion { estado(): EstadoInstalacion; iniciar(): EstadoInstalacion }
const g = globalThis as unknown as { __craftEscritorio?: Map<string, Instalacion> };
function instalador(a: AppCraft, version = a.version): Instalacion {
  const m = (g.__craftEscritorio ??= new Map());
  const clave = `${a.app}@${version}`;
  let i = m.get(clave);
  if (!i && a.compilar) {
    i = crearCompilador({ app: a.app, repo: repoDe(a), commit: a.compilar.commit, version: a.version, verificar: () => versionEscritorio(a.app) });
    m.set(clave, i);
  }
  if (!i) {
    // Las nocturnas vienen sueltas (sin carpeta de primer nivel): `raiz: ""` deja `actual` en donde se descomprimieron.
    const nocturna = a.nocturna ? { ...archivoNocturna(a.app, a.version), raiz: "" } : {};
    i = crearInstalador({ app: a.app, version, base: `https://github.com/${repoDe(a)}/releases/download/v${version}`, carpeta: `${a.app}-escritorio`, ...nocturna, verificar: () => versionEscritorio(a.app) });
    m.set(clave, i);
  }
  return i;
}

/** Geeper puede instalar este programa aquí (las compiladas, sólo en Linux con Rust). */
export const escritorioDisponible = (a: AppCraft): boolean => ESCRITORIO_CRAFT && (!a.compilar || puedeCompilar());

export const instalacionEscritorio = (a: AppCraft): EstadoInstalacion | null => {
  if (!escritorioDisponible(a)) return null;
  const propias = [...(g.__craftEscritorio ?? new Map<string, Instalacion>()).entries()].filter(([k]) => k.startsWith(`${a.app}@`)).map(([, i]) => i.estado());
  return propias.find((e) => ["descargando", "verificando", "descomprimiendo"].includes(e.fase)) ?? propias.find((e) => e.fase === "error") ?? propias.at(-1) ?? instalador(a).estado();
};

const ESTABLE = /^\d+\.\d+\.\d+$/;
/** Se puede elegir su versión: las nocturnas y las que se compilan sólo tienen la fijada en Geeper. */
export const eligeVersion = (a: AppCraft): boolean => !a.nocturna && !a.compilar;

/** Versiones de escritorio que quedaron en disco (la actual y las anteriores), de la más nueva a la más vieja. */
export async function versionesEscritorio(a: AppCraft): Promise<string[]> {
  if (!eligeVersion(a) || !existsSync(dirApp(a.app))) return [];
  return readdirSync(dirApp(a.app)).filter((v) => ESTABLE.test(v)).sort((x, y) => compararVersiones(y, x));
}

/** Vuelve a una versión de escritorio ya instalada (sin descargar nada). */
export async function usarVersionEscritorio(a: AppCraft, version: string): Promise<void> {
  if (!(await versionesEscritorio(a)).includes(version)) throw new Error(`La versión ${version} no está instalada`);
  const base = path.join(dirApp(a.app), version);
  await apuntar(dirApp(a.app), path.join(dirApp(a.app), "actual"), path.join(base, await carpetaRaiz(base, archivoCraft(a.app, version).raiz)));
}

export function instalarEscritorio(a: AppCraft, version = a.version): EstadoInstalacion {
  if (version !== a.version && (!eligeVersion(a) || !ESTABLE.test(version))) throw new Error(`De ${a.nombre} no se puede elegir la versión.`);
  if (!escritorioDisponible(a)) {
    throw new Error(a.compilar ? `${a.nombre} todavía no publica un programa: en esta computadora no se puede compilar.` : `${a.nombre} sólo publica un instalador para este sistema: descárgalo desde su página.`);
  }
  return instalador(a, version).iniciar();
}

/**
 * Apps cuyo zip portable de Windows guarda la configuración y lo que descarga (Ghidra, Java…) junto al
 * programa, es decir, dentro de la carpeta de la versión: al instalar otra versión se perdería todo y lo
 * volvería a bajar. Geeper les da una carpeta fija con la variable que cada una lee.
 */
const DATOS_FIJOS: Record<string, { variable: string; portable: string }> = {
  "craft-anything": { variable: "CRAFT_ANYTHING_CONFIG_DIR", portable: "CraftAnythingData" },
};

/**
 * La carpeta fija de datos de la app (`<herramientas>/<app>-escritorio/datos`) y su variable de entorno.
 * La primera vez pasa ahí los datos que la app ya guardó junto al programa: los de la versión actual o,
 * si se actualizó antes de abrirla con este Geeper, los más recientes de otra versión instalada. Fuera
 * de Windows (o en una app sin datos portables) no hace nada.
 */
export function prepararDatos(
  app: string,
  o: { dirApp?: string; dirPrograma?: string; sistema?: typeof SISTEMA } = {},
): Record<string, string> {
  const d = DATOS_FIJOS[app];
  if (!d || (o.sistema ?? SISTEMA) !== "windows") return {};
  const base = o.dirApp ?? dirApp(app);
  const fija = path.join(base, "datos");
  const portable = existsSync(fija) ? null : datosPortables(base, path.join(o.dirPrograma ?? path.dirname(programa(app)), d.portable), d.portable);
  if (portable) {
    try {
      renameSync(portable, fija);
    } catch {
      // Otro disco o un archivo abierto: se copia y la carpeta vieja se deja de usar.
      cpSync(portable, fija, { recursive: true });
      try {
        rmSync(portable, { recursive: true, force: true });
      } catch {
        /* queda una copia vieja que ya nadie lee */
      }
    }
  }
  mkdirSync(fija, { recursive: true });
  return { [d.variable]: fija };
}

/** Los datos portables a pasar: los de la versión actual o los más recientes de otra (`<base>/<versión>/<carpeta>/`). */
function datosPortables(base: string, actual: string, nombre: string): string | null {
  if (existsSync(actual)) return actual;
  if (!existsSync(base)) return null;
  const otros: { ruta: string; t: number }[] = [];
  for (const v of readdirSync(base, { withFileTypes: true })) {
    if (!v.isDirectory() || v.name === "datos" || v.name.startsWith(".")) continue;
    for (const c of readdirSync(path.join(base, v.name), { withFileTypes: true })) {
      const ruta = path.join(base, v.name, c.name, nombre);
      if (c.isDirectory() && existsSync(ruta)) otros.push({ ruta, t: statSync(ruta).mtimeMs });
    }
  }
  return otros.sort((a, b) => b.t - a.t)[0]?.ruta ?? null;
}

/** Apps que usan los modelos locales de LM Studio (Craft Anything los tiene configurados en sus papeles de IA). */
const USAN_LM_STUDIO = new Set(["craft-anything"]);

/** El CLI de LM Studio en Windows (`%USERPROFILE%\\.lmstudio\\bin\\lms.exe`), o null si no está. */
export function rutaLms(o: { home?: string; sistema?: typeof SISTEMA; existe?: (p: string) => boolean } = {}): string | null {
  if ((o.sistema ?? SISTEMA) !== "windows") return null;
  const p = path.join(o.home ?? os.homedir(), ".lmstudio", "bin", "lms.exe");
  return (o.existe ?? existsSync)(p) ? p : null;
}

/**
 * Enciende el servidor de LM Studio (sin ventana) para que la app encuentre sus modelos aunque LM Studio
 * esté cerrado. Si ya está encendido no hace nada; si falla, la app lo dice al pedir un modelo.
 */
function encenderLmStudio(): void {
  const lms = rutaLms();
  if (!lms) return;
  const hijo = spawn(lms, ["server", "start"], { detached: true, stdio: "ignore", windowsHide: true });
  hijo.on("error", () => {});
  hijo.unref();
}

/** Abre el programa dentro de Geeper o en su propia ventana (ver ventana-integrada.ts). Vale para toda app de escritorio. */
export function abrirEscritorio(a: AppCraft, donde: Donde = "dentro", compatible = false): Promise<Apertura> {
  const p = programa(a.app);
  if (!existsSync(p)) throw new Error(`${a.nombre} no está instalada.`);
  if (USAN_LM_STUDIO.has(a.app)) encenderLmStudio();
  const propio = { ...process.env, ...prepararDatos(a.app) };
  const env = compatible ? entornoCompatible(propio) : propio;
  return abrirPrograma({ id: a.app, ruta: p, cwd: dirDatos(), env }, donde);
}
