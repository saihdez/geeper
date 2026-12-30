/**
 * Abrir carpetas y mostrar archivos en el explorador de la computadora: rustyfiles si está instalado
 * (github.com/gelenmedya/rustyfiles, MIT) y, si no, el del sistema (Explorador, Finder o el de Linux).
 * Todo lo que abra una carpeta en Geeper pasa por aquí. Sin Electron: también lo usa la carcasa de escritorio.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { esWsl, SISTEMA } from "./plataforma";
import { correr } from "./proceso";

export type Lugar = "windows" | "wsl" | "mac" | "linux";
export const LUGAR: Lugar = esWsl() ? "wsl" : SISTEMA;

let local: Promise<string> | null = null;
/** La carpeta de programas de la persona en Windows (%LOCALAPPDATA%), con la ruta que entiende este sistema. */
export function datosLocales(): Promise<string> {
  if (LUGAR === "windows") return Promise.resolve(process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local"));
  local ??= (async () => {
    const r = await correr("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "[Console]::OutputEncoding=[Text.Encoding]::UTF8;$env:LOCALAPPDATA"], { timeout: 30_000, signal: null });
    return (await correr("wslpath", ["-u", r.stdout.trim()], { signal: null })).stdout.trim();
  })();
  local.catch(() => (local = null));
  return local;
}

/** Donde Linux guarda lo que se instala sólo para esta persona. */
export const datosLinux = () => process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share");

/** Dónde queda rustyfiles según cómo se instaló: con su instalador, con su script o con Scoop (función pura). */
export function lugaresRustyfiles(lugar: Lugar, datos: string): string[] {
  if (lugar === "mac") return ["/Applications/rustyfiles.app"];
  // El que pone Geeper (en la carpeta de datos de la persona) o el de su paquete .deb o .rpm.
  if (lugar === "linux") return [path.posix.join(datos, "rustyfiles-app", "AppRun"), "/usr/bin/rustyfiles"];
  const p = lugar === "windows" ? path.win32 : path.posix;
  return [
    p.join(datos, "rustyfiles", "current", "rustyfiles.exe"),
    p.join(datos, "Programs", "rustyfiles", "rustyfiles.exe"),
    p.join(datos, "..", "..", "scoop", "apps", "rustyfiles", "current", "rustyfiles.exe"),
  ];
}

/** El rustyfiles instalado, o null. Se mira cada vez: así vale apenas se instala y deja de valer si se quita. */
export async function rutaRustyfiles(): Promise<string | null> {
  const datos = LUGAR === "mac" ? "" : LUGAR === "linux" ? datosLinux() : await datosLocales().catch(() => null);
  return datos === null ? null : (lugaresRustyfiles(LUGAR, datos).find((r) => existsSync(r)) ?? null);
}

/** La orden que abre `ruta` (ya escrita como la entiende el explorador); con `marcar`, su carpeta con el archivo elegido (función pura). */
export function ordenExplorador(lugar: Lugar, ruta: string, marcar: boolean, rustyfiles: string | null): [string, string[]] {
  if (lugar === "mac") {
    // En Mac rustyfiles recibe carpetas; para señalar el archivo está Finder.
    if (rustyfiles) return ["open", ["-a", rustyfiles, marcar ? path.posix.dirname(ruta) : ruta]];
    return ["open", marcar ? ["-R", ruta] : [ruta]];
  }
  if (lugar === "linux" && !rustyfiles) return ["xdg-open", [marcar ? path.posix.dirname(ruta) : ruta]];
  if (rustyfiles) return [rustyfiles, marcar ? ["--select", ruta] : [ruta]];
  return ["explorer.exe", [marcar ? `/select,${ruta}` : ruta]];
}

/** Abre un programa y lo deja andando por su cuenta. */
export function lanzar([cmd, args]: [string, string[]]): Promise<void> {
  return new Promise((ok, mal) => {
    const h = spawn(cmd, args, { detached: true, stdio: "ignore", windowsHide: false });
    h.once("error", mal);
    h.once("spawn", () => (h.unref(), ok()));
  });
}

/** Abre un programa de Windows como si la persona le hiciera doble clic: sigue abierto aunque Geeper se cierre. */
export const abrirPrograma = (rutaWindows: string): Promise<void> => lanzar(["explorer.exe", [rutaWindows]]);

async function abrir(ruta: string, marcar: boolean): Promise<void> {
  try {
    const destino = LUGAR === "wsl" ? (await correr("wslpath", ["-w", ruta], { signal: null })).stdout.trim() : ruta;
    const rustyfiles = await rutaRustyfiles();
    const sistema = () => lanzar(ordenExplorador(LUGAR, destino, marcar, null));
    // Si rustyfiles no arranca (un antivirus lo bloqueó), la carpeta se abre igual con el del sistema.
    await (rustyfiles ? lanzar(ordenExplorador(LUGAR, destino, marcar, rustyfiles)).catch(sistema) : sistema());
  } catch {
    throw new Error("No se pudo abrir el explorador de archivos en esta computadora.");
  }
}

/** La orden que abre una dirección en el navegador de la persona; desde WSL, el de Windows (función pura). */
export function ordenNavegador(lugar: Lugar, url: string): [string, string[]] {
  return [{ mac: "open", linux: "xdg-open", windows: "explorer.exe", wsl: "explorer.exe" }[lugar], [url]];
}

export const abrirEnNavegador = (url: string): Promise<void> =>
  lanzar(ordenNavegador(LUGAR, url)).catch(() => { throw new Error("No pude abrir el navegador. Ábrelo tú y entra a Geeper desde ahí."); });

export const abrirCarpeta = (dir: string) => abrir(dir, false);
/** Abre la carpeta de `archivo` con el archivo señalado. */
export const mostrarArchivo = (archivo: string) => abrir(archivo, true);
