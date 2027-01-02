/**
 * Apps Craft que todavía no publican ningún programa (hoy, FontCraft): en Linux con Rust, «Instalar» baja el
 * código en el commit fijado, lo compila como dice su guía (`cargo build --locked --release -p <app>`, con
 * prioridad baja: usa el procesador, no la tarjeta) y deja el programa en <herramientas>/<app>-escritorio/<versión>,
 * con el mismo `actual` que las demás. En otros sistemas, Media muestra el enlace al código.
 */
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { apuntar, type EstadoInstalacion } from "./instalar-craft";
import { SISTEMA } from "./plataforma";
import { correr } from "./proceso";
import { ESTUDIO } from "./rutas";

export interface Compilable {
  app: string;
  /** owner/repo en GitHub. */
  repo: string;
  /** Commit fijado (se compila siempre el mismo código). */
  commit: string;
  /** Versión con la que se guarda (`<versión del Cargo.toml>+<commit corto>`). */
  version: string;
  verificar: () => Promise<string | null>;
}

/** `cargo` de rustup (una app abierta desde el menú no hereda el PATH de la terminal) o el del PATH. */
export function rutaCargo(home = os.homedir(), existe: (p: string) => boolean = existsSync): string | null {
  const propio = path.join(home, ".cargo", "bin", "cargo");
  if (existe(propio)) return propio;
  for (const d of (process.env.PATH ?? "").split(path.delimiter)) if (d && existe(path.join(d, "cargo"))) return path.join(d, "cargo");
  return null;
}

/** Se puede compilar aquí: Linux x86_64 con Rust instalado. */
export const puedeCompilar = () => SISTEMA === "linux" && process.arch === "x64" && rutaCargo() !== null;

/**
 * Bibliotecas de desarrollo abiertas sin `sudo` (paquetes .deb bajados con `apt-get download` y abiertos con
 * `dpkg-deb -x`): si existen, se suman al PKG_CONFIG_PATH. Ver docs/DECISIONES.md §73.
 */
export function entornoCompilar(
  home = os.homedir(),
  existe: (p: string) => boolean = existsSync,
  env: Record<string, string | undefined> = process.env,
): Record<string, string> {
  const raiz = path.join(home, ".local", "opt", "craft-deps", "raiz", "usr");
  const extra = [path.join(raiz, "lib", "x86_64-linux-gnu", "pkgconfig"), path.join(raiz, "share", "pkgconfig")].filter(existe);
  const cargo = path.join(home, ".cargo", "bin");
  return {
    PATH: [cargo, env.PATH ?? ""].filter(Boolean).join(path.delimiter),
    ...(extra.length ? { PKG_CONFIG_PATH: [...extra, env.PKG_CONFIG_PATH ?? ""].filter(Boolean).join(path.delimiter) } : {}),
  };
}

export function crearCompilador(c: Compilable) {
  const dir = path.join(ESTUDIO, `${c.app}-escritorio`);
  const fuente = path.join(ESTUDIO, `${c.app}-fuente`);
  let estado: EstadoInstalacion = { fase: "inactiva", progreso: 0, detalle: "" };
  let enCurso: Promise<void> | null = null;

  async function compilar(): Promise<void> {
    const cargo = rutaCargo();
    if (!puedeCompilar() || !cargo) throw new Error("Para instalarla hace falta Linux con Rust instalado (rustup).");
    const env = entornoCompilar();
    estado = { fase: "descargando", progreso: 0, detalle: "Bajando el código…" };
    if (!existsSync(path.join(fuente, ".git"))) {
      await fs.mkdir(fuente, { recursive: true });
      await correr("git", ["init", "-q"], { cwd: fuente });
      await correr("git", ["remote", "add", "origin", `https://github.com/${c.repo}.git`], { cwd: fuente });
    }
    await correr("git", ["fetch", "-q", "--depth", "1", "origin", c.commit], { cwd: fuente, timeout: 600_000 });
    await correr("git", ["checkout", "-q", "--force", c.commit], { cwd: fuente });
    estado = { fase: "descomprimiendo", progreso: 0.1, detalle: "Compilando el programa: tarda de 10 a 20 minutos y no usa la tarjeta de video…" };
    const r = await correr("nice", ["-n", "19", cargo, "build", "--locked", "--release", "-p", c.app], { cwd: fuente, env, timeout: 3_600_000, permitirFallo: true });
    if (r.codigo !== 0) throw new Error(`No se pudo compilar: ${(r.stderr.trim().split("\n").filter((l) => /^error/.test(l))[0] ?? r.stderr.trim().split("\n").at(-1) ?? "").slice(0, 300)}`);
    estado = { fase: "verificando", progreso: 0.95, detalle: "Comprobando que arranque…" };
    const destino = path.join(dir, c.version);
    await fs.rm(destino, { recursive: true, force: true });
    await fs.mkdir(destino, { recursive: true });
    await fs.copyFile(path.join(fuente, "target", "release", c.app), path.join(destino, c.app));
    await fs.chmod(path.join(destino, c.app), 0o755);
    const actual = path.join(dir, "actual");
    const anterior = await fs.readlink(actual).catch(() => null);
    await apuntar(dir, actual, destino);
    const v = await c.verificar().catch(() => null);
    if (!v) {
      if (anterior && anterior !== destino) await apuntar(dir, actual, anterior);
      throw new Error("Se compiló pero no arranca.");
    }
    estado = { fase: "lista", progreso: 1, detalle: `Instalada: ${v}` };
  }

  return {
    estado: () => estado,
    iniciar(): EstadoInstalacion {
      if (!enCurso) {
        estado = { fase: "descargando", progreso: 0, detalle: "Empezando…" };
        enCurso = compilar()
          .catch((e: unknown) => {
            estado = { fase: "error", progreso: 0, detalle: e instanceof Error ? e.message : String(e) };
          })
          .finally(() => {
            enCurso = null;
          });
      }
      return estado;
    },
  };
}
