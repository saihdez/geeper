/**
 * Instalar Claude Code o Codex desde Geeper, para quien no los tiene (la primera vez, en una PC nueva).
 *
 * Sin npm ni terminal: se baja del registro de npm sólo el paquete de esta computadora (el programa ya
 * armado, sin código que corra al instalar), se comprueba su huella (sha512) y se abre con `tar`, que traen
 * Windows 10+, macOS y Linux. Queda en la carpeta de herramientas de Geeper; buscarPrograma y rutaCodex lo
 * encuentran ahí si la persona no tiene uno propio.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import path from "node:path";
import { ESTUDIO } from "./rutas";

export type Programa = "claude" | "codex";

/** Dónde quedan los programas que instala Geeper. */
export const DIR_PROGRAMAS = path.join(ESTUDIO, "programas");

const PLATAFORMAS = new Set(["win32-x64", "win32-arm64", "darwin-x64", "darwin-arm64", "linux-x64", "linux-arm64"]);

/** «win32-x64», «darwin-arm64»…: el sufijo de los paquetes de cada sistema (null si no hay uno). */
export function plataformaNpm(plataforma: NodeJS.Platform = process.platform, arch: string = process.arch): string | null {
  const p = `${plataforma}-${arch}`;
  return PLATAFORMAS.has(p) ? p : null;
}

/** La dirección, en el registro de npm, de los datos del paquete de esta computadora (pura). */
export function datosPaquete(programa: Programa, plataforma: string, version: string): string {
  return programa === "claude"
    ? `https://registry.npmjs.org/@anthropic-ai/claude-code-${plataforma}/${version}`
    : `https://registry.npmjs.org/@openai/codex/${version}-${plataforma}`;
}

/** El programa que instaló Geeper, si está (null si no). */
export function programaInstalado(
  programa: Programa,
  dir = DIR_PROGRAMAS,
  plataforma: NodeJS.Platform = process.platform,
  existe: (ruta: string) => boolean = existsSync,
  listar: (ruta: string) => string[] = (r) => (existsSync(r) ? readdirSync(r) : []),
): string | null {
  const exe = plataforma === "win32" ? ".exe" : "";
  const base = path.join(dir, programa, "package");
  if (programa === "claude") {
    const r = path.join(base, `claude${exe}`);
    return existe(r) ? r : null;
  }
  // Codex: package/vendor/<sistema>/bin/codex
  for (const triple of listar(path.join(base, "vendor"))) {
    const r = path.join(base, "vendor", triple, "bin", `codex${exe}`);
    if (existe(r)) return r;
  }
  return null;
}

interface Instalando { pct: number; error?: string; termino: boolean }
const almacen = globalThis as typeof globalThis & { __geeperInstalando?: Map<Programa, Instalando> };
const enCurso = (almacen.__geeperInstalando ??= new Map());

/** Cómo va la instalación (si hay una): el porcentaje bajado y el error si falló. */
export function estadoInstalacion(programa: Programa): { pct: number; error?: string } | null {
  const e = enCurso.get(programa);
  if (!e) return null;
  if (e.termino && !e.error) {
    enCurso.delete(programa);
    return null;
  }
  return { pct: e.pct, error: e.error };
}

/** Empieza a instalar (en segundo plano); estadoInstalacion dice cómo va. */
export function instalarPrograma(programa: Programa): void {
  const previa = enCurso.get(programa);
  if (previa && !previa.termino) return;
  const e: Instalando = { pct: 0, termino: false };
  enCurso.set(programa, e);
  void instalar(programa, (pct) => (e.pct = pct)).then(
    () => (e.termino = true),
    (err: unknown) => {
      console.error(`[instalar ${programa}]`, err);
      e.error = "No se pudo instalar. Revisa tu conexión a internet y vuelve a intentarlo.";
      e.termino = true;
    },
  );
}

async function instalar(programa: Programa, progreso: (pct: number) => void): Promise<void> {
  const plataforma = plataformaNpm();
  if (!plataforma) throw new Error(`No hay ${programa} para ${process.platform}-${process.arch}`);
  // La última versión del programa principal, y el paquete de esta computadora en esa versión.
  const principal = programa === "claude" ? "@anthropic-ai/claude-code" : "@openai/codex";
  const ultima = (await pedirJson(`https://registry.npmjs.org/${principal}/latest`)) as { version?: string };
  if (!ultima.version || !/^[\w.+-]+$/.test(ultima.version)) throw new Error("versión desconocida");
  const datos = (await pedirJson(datosPaquete(programa, plataforma, ultima.version))) as { dist?: { tarball?: string; integrity?: string } };
  const { tarball, integrity } = datos.dist ?? {};
  if (!tarball?.startsWith("https://registry.npmjs.org/") || !integrity?.startsWith("sha512-")) throw new Error("paquete sin huella");

  mkdirSync(DIR_PROGRAMAS, { recursive: true });
  const archivo = path.join(DIR_PROGRAMAS, `${programa}.tgz`);
  const nuevo = path.join(DIR_PROGRAMAS, `${programa}.nuevo`);
  const final = path.join(DIR_PROGRAMAS, programa);
  try {
    await bajar(tarball, archivo, integrity.slice("sha512-".length), progreso);
    rmSync(nuevo, { recursive: true, force: true });
    mkdirSync(nuevo, { recursive: true });
    await abrirTar(archivo, nuevo);
    rmSync(final, { recursive: true, force: true });
    renameSync(nuevo, final);
    const listo = programaInstalado(programa);
    if (!listo) throw new Error("el paquete no trae el programa");
    if (process.platform !== "win32") chmodSync(listo, 0o755);
    progreso(100);
  } finally {
    rmSync(archivo, { force: true });
    rmSync(nuevo, { recursive: true, force: true });
  }
}

async function pedirJson(url: string): Promise<unknown> {
  const r = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.json();
}

/** Baja el paquete a `destino` con su avance (0-95 %) y comprueba que su sha512 sea el publicado. */
async function bajar(url: string, destino: string, sha512: string, progreso: (pct: number) => void): Promise<void> {
  const r = await fetch(url, { signal: AbortSignal.timeout(30 * 60_000) });
  if (!r.ok || !r.body) throw new Error(`${url}: ${r.status}`);
  const total = Number(r.headers.get("content-length")) || 0;
  const hash = createHash("sha512");
  const salida = createWriteStream(destino);
  let llevo = 0;
  try {
    for await (const pedazo of r.body as unknown as AsyncIterable<Uint8Array>) {
      hash.update(pedazo);
      llevo += pedazo.length;
      if (!salida.write(pedazo)) await new Promise<void>((ok) => salida.once("drain", () => ok()));
      if (total) progreso(Math.min(95, Math.floor((llevo / total) * 95)));
    }
  } finally {
    await new Promise<void>((ok) => salida.end(() => ok()));
  }
  if (hash.digest("base64") !== sha512) throw new Error("la huella del paquete no coincide");
}

function abrirTar(archivo: string, dir: string): Promise<void> {
  // En Windows, el tar del sistema (no uno de Git o MSYS que pudiera estar antes en el PATH).
  const tar = process.platform === "win32" ? path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe") : "tar";
  return new Promise((ok, mal) => {
    const hijo = spawn(tar, ["-xzf", archivo, "-C", dir], { stdio: "ignore", windowsHide: true });
    hijo.on("error", mal);
    hijo.on("close", (c) => (c === 0 ? ok() : mal(new Error(`tar terminó con ${c}`))));
  });
}
