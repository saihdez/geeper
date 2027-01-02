/**
 * Empaqueta Geeper como app de escritorio para el sistema donde corre (Windows → instalador NSIS .exe,
 * macOS → .dmg, Linux → AppImage y .deb). En CI lo corre .github/workflows/escritorio.yml en
 * una máquina de cada sistema. Ver docs/ESCRITORIO.md.
 *
 *   pnpm tsx scripts/escritorio/empaquetar.ts            todo: build + preparación + instalador
 *   pnpm tsx scripts/escritorio/empaquetar.ts --sin-instalador   deja escritorio-app/ lista (para probar con electron)
 *
 * Pasos: next build (standalone) → bundles con esbuild (carcasa, worker, preparar-db) → carpeta
 * escritorio-app/ con node_modules plano (npm) → better-sqlite3 recompilado para Electron → esquema.sql,
 * py/, docs/fuentes.json → ffmpeg, uv y whisper de este sistema verificados (SHA-256 o commit) → Islote (.NET) → electron-builder.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { build } from "esbuild";
import { unzipSync } from "fflate";
import { electronDelRepo, probarApp } from "./probar-app";
import { armarIslote } from "./armar-islote";
import { copiarStandalone, faltantesApp, podarNodeModules, revisarStandalone, tamanoCarpeta } from "./armado";
import { CANAL_INTEGRACION, canalDe } from "../../escritorio/actualizar";

const REPO = path.resolve(__dirname, "..", "..");
const APP = path.join(REPO, "escritorio-app");
const ELECTRON = JSON.parse(fs.readFileSync(path.join(REPO, "node_modules", "electron", "package.json"), "utf8")).version as string;
const raiz = JSON.parse(fs.readFileSync(path.join(REPO, "package.json"), "utf8")) as { version: string; dependencies: Record<string, string> };
/**
 * Versión y canal de actualizaciones de este build. Los pone CI (.github/workflows/escritorio.yml): cada build de
 * integración lleva una versión mayor que la anterior y la dirección de su release, y así la app instalada se
 * actualiza sola (escritorio/actualizar.ts). Uno armado a mano sigue el canal de integración, pero sólo se
 * reemplaza cuando la persona toca «Actualizar».
 */
const VERSION = process.env.GEEPER_VERSION || raiz.version;
if (!/^\d+\.\d+\.\d+$/.test(VERSION)) throw new Error(`GEEPER_VERSION no es una versión x.y.z: ${VERSION}`);
const A_MANO = !process.env.GEEPER_ACTUALIZACIONES;
const CANAL = process.env.GEEPER_ACTUALIZACIONES || CANAL_INTEGRACION;
if (!canalDe({ geeper: { actualizaciones: CANAL } }, "win32")) throw new Error(`GEEPER_ACTUALIZACIONES no es una release de GitHub: ${CANAL}`);
const sinInstalador = process.argv.includes("--sin-instalador");
const plataforma = `${process.platform}-${process.arch}`;

const win = process.platform === "win32";
function correr(cmd: string, args: string[], op: { cwd?: string; env?: Record<string, string> } = {}) {
  console.log(`$ ${cmd} ${args.join(" ")}`);
  // En Windows npm/npx/pnpm son .cmd: hace falta la shell para encontrarlos.
  execFileSync(cmd, args, { cwd: op.cwd ?? REPO, env: { ...process.env, ...op.env }, stdio: "inherit", shell: win });
}
const copiar = (de: string, a: string) => fs.cpSync(de, a, { recursive: true, dereference: true });

async function bajarVerificado(url: string, sha256: string): Promise<Buffer> {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error(`${url} respondió ${r.status}`);
      const datos = Buffer.from(await r.arrayBuffer());
      const suma = createHash("sha256").update(datos).digest("hex");
      if (suma !== sha256) throw new Error(`${url}: SHA-256 ${suma}, se esperaba ${sha256}. No se empaqueta.`);
      return datos;
    } catch (e) {
      if (i >= 3 || String(e).includes("SHA-256")) throw e;
      await new Promise((r) => setTimeout(r, 3000 * i));
    }
  }
}

interface Archivo { url: string; sha256: string; sacar: Record<string, string> }
interface Compilar { repo: string; tag: string; commit: string; cmake: string[]; objetivo: string; sacar: Record<string, string> }
interface Recurso { version: string; archivos?: Archivo[]; copiarDe?: string[]; compilar?: Compilar }

/** Contenido de un .zip, .tar.gz o .tar.xz como {ruta: bytes}. Los tar se abren con el `tar` del sistema (macOS, Windows y Linux lo traen). */
function abrir(url: string, datos: Buffer): Record<string, Uint8Array> {
  if (url.endsWith(".zip")) return unzipSync(new Uint8Array(datos));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-recurso-"));
  try {
    fs.writeFileSync(path.join(tmp, "a.tar"), datos);
    fs.mkdirSync(path.join(tmp, "x"));
    execFileSync("tar", ["-xf", path.join(tmp, "a.tar"), "-C", path.join(tmp, "x")]);
    const salida: Record<string, Uint8Array> = {};
    for (const e of fs.readdirSync(path.join(tmp, "x"), { recursive: true, withFileTypes: true })) {
      if (!e.isFile()) continue;
      const abs = path.join(e.parentPath, e.name);
      salida[path.relative(path.join(tmp, "x"), abs).split(path.sep).join("/")] = fs.readFileSync(abs);
    }
    return salida;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** Compila un programa desde un tag fijado, comprobando que el tag apunte al commit esperado. */
function compilar(c: Compilar, destino: string) {
  const fuente = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-compilar-"));
  try {
    correr("git", ["clone", "--depth", "1", "--branch", c.tag, c.repo, fuente]);
    const commit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: fuente, encoding: "utf8" }).trim();
    if (commit !== c.commit) throw new Error(`${c.repo} ${c.tag} apunta a ${commit}, se esperaba ${c.commit}. No se empaqueta.`);
    correr("cmake", ["-B", "build", ...c.cmake], { cwd: fuente });
    correr("cmake", ["--build", "build", "--config", "Release", "--target", c.objetivo, "-j"], { cwd: fuente });
    for (const [dentro, nombre] of Object.entries(c.sacar)) fs.copyFileSync(path.join(fuente, dentro), path.join(destino, nombre));
  } finally {
    fs.rmSync(fuente, { recursive: true, force: true });
  }
}

/**
 * Programas de este sistema en escritorio-app/recursos/<programa>/ (escritorio/recursos.json): ffmpeg y
 * ffprobe, uv (crea los Python del estudio sin que haga falta instalar Python) y whisper-cli.
 */
async function recursos() {
  const manifiesto = JSON.parse(fs.readFileSync(path.join(REPO, "escritorio", "recursos.json"), "utf8")) as Record<string, Record<string, Recurso> | string>;
  for (const [programa, porSistema] of Object.entries(manifiesto)) {
    if (typeof porSistema === "string") continue; // $comentario
    const m = porSistema[plataforma];
    if (!m) throw new Error(`No hay ${programa} fijado para ${plataforma} en escritorio/recursos.json`);
    if (!m.archivos && !m.copiarDe && !m.compilar) {
      console.log(`${programa}: ${m.version}`);
      continue;
    }
    const destino = path.join(APP, "recursos", programa);
    fs.mkdirSync(destino, { recursive: true });
    for (const de of m.copiarDe ?? []) {
      const abs = de.replace(/^~/, os.homedir());
      fs.copyFileSync(abs, path.join(destino, path.basename(abs)));
    }
    for (const a of m.archivos ?? []) {
      console.log(`Bajando ${a.url}`);
      const contenido = abrir(a.url, await bajarVerificado(a.url, a.sha256));
      for (const [dentro, nombre] of Object.entries(a.sacar)) {
        const bytes = contenido[dentro];
        if (!bytes) throw new Error(`${a.url} no trae ${dentro}`);
        fs.writeFileSync(path.join(destino, nombre), bytes);
      }
    }
    if (m.compilar) compilar(m.compilar, destino);
    if (!win) for (const f of fs.readdirSync(destino)) fs.chmodSync(path.join(destino, f), 0o755);
    console.log(`${programa} ${m.version}: ${fs.readdirSync(destino).join(", ")}`);
  }
}

/** Bundles de la carcasa (CJS, la carga Electron) y de los procesos hijos (ESM, los corre su Node). */
async function bundles() {
  const comun = { bundle: true, platform: "node" as const, target: "node22", sourcemap: true, logLevel: "warning" as const, alias: { "@": path.join(REPO, "src") } };
  await build({ ...comun, entryPoints: [path.join(REPO, "escritorio", "main.ts")], outfile: path.join(APP, "main.cjs"), format: "cjs", external: ["electron"] });
  // ESM: el cliente de Prisma generado usa import.meta. `require` para las dependencias CJS empaquetadas.
  const banner = { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" };
  // shady.mjs: el servicio de ShadyAI, que la app enciende con su propio Node (src/servicios/shady/cliente.ts).
  for (const [entrada, salida] of [["worker/index.ts", "worker.mjs"], ["escritorio/preparar-db.ts", "preparar-db.mjs"], ["scripts/puerta-web.ts", "puerta-web.mjs"], ["scripts/shady/servidor.ts", "shady.mjs"]] as const) {
    // playwright-core (comfyui.ts pasa los workflows al formato de la API con Chrome) busca su package.json
    // junto a su código: empaquetado dentro de worker.mjs fallaba con «Cannot find module
    // resources\package.json». Va aparte, en node_modules (abajo).
    await build({ ...comun, entryPoints: [path.join(REPO, entrada)], outfile: path.join(APP, salida), format: "esm", banner, external: ["better-sqlite3", "playwright-core"] });
  }
  // Arranca el servidor y el worker y los apaga en orden cuando la carcasa cierra (escritorio/main.ts).
  fs.copyFileSync(path.join(REPO, "escritorio", "vigia.mjs"), path.join(APP, "vigia.mjs"));
}

async function main() {
  console.log(`Geeper ${VERSION} para ${plataforma} (Electron ${ELECTRON})${CANAL ? `, se actualiza desde ${CANAL}` : ""}`);
  fs.rmSync(APP, { recursive: true, force: true });
  fs.mkdirSync(APP, { recursive: true });

  // 1. Next standalone.
  correr("pnpm", ["exec", "next", "build"], { env: { GEEPER_STANDALONE: "1", NEXT_TELEMETRY_DISABLED: "1" } });
  const standalone = path.join(APP, "standalone");
  const dist = path.join(REPO, ".next-escritorio");
  // Sólo server.js, package.json y .next-escritorio: el standalone arrastra la raíz del repo (ESC-15).
  copiarStandalone(path.join(dist, "standalone"), standalone);
  copiar(path.join(dist, "static"), path.join(standalone, ".next-escritorio", "static"));
  if (fs.existsSync(path.join(REPO, "public"))) copiar(path.join(REPO, "public"), path.join(standalone, "public"));
  revisarStandalone(standalone);

  // 2. Bundles.
  await bundles();

  // 3. node_modules plano (npm, sin los enlaces de pnpm, que no sobreviven al instalador) con las
  //    versiones exactas que usa el servidor, más Hyperframes (se corre como CLI) y gsap (el render lo usa sin internet). better-sqlite3 es la
  //    versión del adaptador de Prisma: un solo módulo nativo, recompilado para Electron.
  const real = (paquete: string) => fs.realpathSync(path.join(REPO, "node_modules", paquete));
  const versionDe = (dir: string) => JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8")).version as string;
  const adaptador = real("@prisma/adapter-better-sqlite3");
  const deps: Record<string, string> = {
    next: versionDe(real("next")),
    react: versionDe(real("react")),
    "react-dom": versionDe(real("react-dom")),
    "@prisma/client": versionDe(real("@prisma/client")),
    "@prisma/adapter-better-sqlite3": versionDe(adaptador),
    "better-sqlite3": versionDe(path.join(adaptador, "..", "..", "better-sqlite3")),
    hyperframes: process.env.GEEPER_HYPERFRAMES_VERSION ?? "0.10.79",
    // REN-10: el render copia node_modules/gsap/dist/gsap.min.js al proyecto en vez de bajarlo del CDN.
    gsap: versionDe(real("gsap")),
    "playwright-core": versionDe(real("playwright-core")),
  };
  // Turbopack pide algunos paquetes con un nombre con hash (p. ej. @prisma/client-ad5a…), que en el build
  // son enlaces en .next-escritorio/node_modules. electron-builder descarta todo node_modules que no esté
  // en la raíz de la app, así que se declaran como alias de npm (`npm:@prisma/client@7.10.1`): npm los
  // instala en escritorio-app/node_modules, y el servidor los encuentra subiendo carpetas.
  const aliasDe = (dir: string): string[] =>
    !fs.existsSync(dir) ? [] : fs.readdirSync(dir).flatMap((n) => (n.startsWith("@") ? fs.readdirSync(path.join(dir, n)).map((m) => `${n}/${m}`) : [n]));
  for (const nombreAlias of aliasDe(path.join(dist, "standalone", ".next-escritorio", "node_modules"))) {
    const destino = fs.realpathSync(path.join(dist, "standalone", ".next-escritorio", "node_modules", nombreAlias));
    const pkg = JSON.parse(fs.readFileSync(path.join(destino, "package.json"), "utf8")) as { name: string; version: string };
    deps[nombreAlias] = `npm:${pkg.name}@${pkg.version}`;
    console.log(`alias ${nombreAlias} → ${deps[nombreAlias]}`);
  }
  fs.writeFileSync(path.join(APP, "package.json"), JSON.stringify({
    name: "geeper", productName: "Geeper", version: VERSION, private: true, main: "main.cjs",
    description: "Estudio de video en tu computadora", author: "Dimerso", dependencies: deps,
    geeper: { actualizaciones: CANAL, ...(A_MANO ? { aMano: true } : {}) },
  }, null, 2));
  // --legacy-peer-deps: @prisma/client pide `prisma` (la CLI con sus motores) como par; en la app no hace falta.
  correr("npm", ["install", "--omit=dev", "--no-audit", "--no-fund", "--legacy-peer-deps"], { cwd: APP });
  // better-sqlite3 no publica binarios para Electron 44: hay que compilarlo (Python + compilador de C++). En la
  // PC del dueño no hay compilador; ahí se reusa uno ya compilado para exactamente estas versiones
  // (GEEPER_SQLITE_ARMADO: carpeta con better-sqlite3-<versión>-electron-<versión>-<sistema>-<arq>.node,
  // sacado de una instalación armada en GitHub). Si no está el de estas versiones, se compila como siempre.
  const sqlite = path.join(APP, "node_modules", "better-sqlite3");
  const armado = process.env.GEEPER_SQLITE_ARMADO
    ? path.join(process.env.GEEPER_SQLITE_ARMADO, `better-sqlite3-${versionDe(sqlite)}-electron-${ELECTRON}-${process.platform}-${process.arch}.node`)
    : null;
  if (armado && fs.existsSync(armado)) {
    fs.mkdirSync(path.join(sqlite, "build", "Release"), { recursive: true });
    fs.copyFileSync(armado, path.join(sqlite, "build", "Release", "better_sqlite3.node"));
    console.log(`better-sqlite3 para Electron ${ELECTRON}: el ya compilado de ${armado}`);
  } else {
    correr("pnpm", ["exec", "electron-rebuild", "--version", ELECTRON, "--module-dir", APP, "--only", "better-sqlite3", "--force"]);
    // electron-rebuild también alcanza el better-sqlite3 del repo (sube por las carpetas) y el estudio de
    // desarrollo dejaría de abrir su base: se vuelve a dejar compilado para Node.
    correr("pnpm", ["rebuild", "better-sqlite3"]);
  }
  // Turbopack también pide better-sqlite3 con un nombre con hash (alias de npm, ver arriba): npm le pone el
  // binario para Node, no el de Electron, y la base no abre («compiled against a different Node.js version»).
  // Todas las copias llevan el mismo binario recién armado.
  const binario = path.join(sqlite, "build", "Release", "better_sqlite3.node");
  for (const n of fs.readdirSync(path.join(APP, "node_modules")).filter((x) => /^better-sqlite3-[0-9a-f]+$/.test(x))) {
    const destinoAlias = path.join(APP, "node_modules", n, "build", "Release");
    fs.mkdirSync(destinoAlias, { recursive: true });
    fs.copyFileSync(binario, path.join(destinoAlias, "better_sqlite3.node"));
    console.log(`better-sqlite3 para Electron también en ${n}`);
  }
  // Lo que no se usa al correr (compilador de Next, sharp, Prisma de otras bases, fuentes de SQLite): ESC-04.
  const nm = path.join(APP, "node_modules");
  const antes = tamanoCarpeta(nm);
  const podado = podarNodeModules(nm);
  console.log(`node_modules: ${((antes - tamanoCarpeta(nm)) / 1048576).toFixed(0)} MB menos (${podado.length} entradas borradas)`);
  if (!fs.existsSync(path.join(nm, "better-sqlite3", "build", "Release", "better_sqlite3.node"))) throw new Error("Falta better_sqlite3.node en la app tras la poda.");

  // El servidor resuelve sus paquetes subiendo hasta escritorio-app/node_modules: su propio node_modules
  // (con enlaces absolutos de pnpm) sobra. Y no puede quedar ningún node_modules fuera de la raíz: el
  // instalador no lo llevaría (así se perdió @prisma/client-… en la primera prueba en Windows).
  fs.rmSync(path.join(standalone, "node_modules"), { recursive: true, force: true });
  const anidados = fs
    .readdirSync(APP, { recursive: true, withFileTypes: true })
    .filter((e) => e.isDirectory() && e.name === "node_modules" && !path.join(e.parentPath, e.name).startsWith(path.join(APP, "node_modules")));
  if (anidados.length) throw new Error(`Hay node_modules fuera de la raíz de la app (el instalador no los lleva): ${anidados.map((e) => e.parentPath).join(", ")}`);
  const quedan = fs.readdirSync(APP, { recursive: true, withFileTypes: true }).filter((e) => e.isSymbolicLink() && !e.parentPath.includes(`${path.sep}node_modules${path.sep}.bin`));
  if (quedan.length) throw new Error(`Quedaron enlaces simbólicos en la app (no viajan en el instalador): ${quedan.slice(0, 5).map((e) => path.join(e.parentPath, e.name)).join(", ")}`);
  // La vista previa copia este archivo en tiempo de ejecución (vista-previa.ts): sin él, no hay vista previa.
  if (!fs.existsSync(path.join(APP, "node_modules", "hyperframes", "dist", "hyperframe.runtime.iife.js"))) throw new Error("Falta hyperframes/dist/hyperframe.runtime.iife.js en la app (la vista previa lo necesita).");

  // 4. Lo que el código lee en tiempo de ejecución (RAIZ_REPO = la carpeta de la app).
  const esquema = execFileSync(process.execPath, [path.join(REPO, "node_modules", "prisma", "build", "index.js"), "migrate", "diff", "--from-empty", "--to-schema", "prisma/schema.prisma", "--script"], { cwd: REPO, encoding: "utf8" });
  fs.writeFileSync(path.join(APP, "esquema.sql"), esquema.slice(esquema.indexOf("--")));
  copiar(path.join(REPO, "py"), path.join(APP, "py"));
  fs.rmSync(path.join(APP, "py", "__pycache__"), { recursive: true, force: true });
  // Música y efectos libres (CC0, src/lib/audio-libre.ts): unos 17 MB.
  copiar(path.join(REPO, "audio-libre"), path.join(APP, "audio-libre"));
  // Efectos animados en pixel art (MIT, src/lib/efectos-animados.ts): unos 8 MB.
  copiar(path.join(REPO, "efectos-animados"), path.join(APP, "efectos-animados"));
  fs.mkdirSync(path.join(APP, "docs"), { recursive: true });
  fs.copyFileSync(path.join(REPO, "docs", "fuentes.json"), path.join(APP, "docs", "fuentes.json"));

  // 5. Programas de este sistema (ffmpeg, uv, whisper).
  await recursos();
  armarIslote(path.join(APP, "recursos", "islote"), VERSION);

  // Lo que se lee en tiempo de ejecución tiene que estar: si no, se vería en el equipo de alguien.
  const falta = faltantesApp(APP);
  if (falta.length) throw new Error(`A la app le falta lo que necesita al correr: ${falta.join(", ")}`);
  // Se abre la app armada una vez (con el Node de Electron) antes de hacer el instalador: ESC-12.
  if (process.env.GEEPER_SIN_PRUEBA !== "1") {
    const fallas = await probarApp({ app: APP, ejecutable: electronDelRepo() });
    if (fallas.length) throw new Error(`La app armada no funciona; no se hace el instalador:\n  ${fallas.join("\n  ")}`);
  }

  if (sinInstalador) {
    console.log(`Lista: ${APP}\nProbar: pnpm exec electron ${APP}`);
    return;
  }
  // 6. Instalador.
  correr("pnpm", ["exec", "electron-builder", "--config", path.join(REPO, "escritorio", "electron-builder.yml"), "--projectDir", APP, "--publish", "never",
    // La app no trae electron en su node_modules (lo pone electron-builder): se le dice la versión.
    `-c.electronVersion=${ELECTRON}`,
    // Para probar en una red lenta: usar el Electron ya instalado en vez de bajarlo otra vez.
    ...(process.env.GEEPER_ELECTRON_DIST ? [`-c.electronDist=${process.env.GEEPER_ELECTRON_DIST}`] : []),
    // electron-builder deja resources/app-update.yml (electron-updater lo necesita para su caché de
    // descargas). Sólo lo escribe: --publish never no sube nada; la release la arma CI.
    "-c.publish.provider=generic", `-c.publish.url=${CANAL}`], {
    env: { CSC_IDENTITY_AUTO_DISCOVERY: "false" },
  });
  console.log(`Instalador en ${path.join(REPO, "dist-escritorio")}`);
}

void main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
