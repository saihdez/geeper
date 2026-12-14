/**
 * ArtCraft (github.com/storytold/artcraft, MIT o Apache-2.0) en Media: imagen y video con IA, con lienzo y
 * escenas 3D. No tiene versión para el navegador ni CLI, y sus releases usan otra etiqueta que las apps
 * Craft, así que va aparte: Geeper instala el tarball oficial de Linux de la versión fijada, verificado con
 * la suma SHA-256 fijada aquí, y lo abre en su propia ventana (usa WebKitGTK 4.1 del sistema). En otros
 * sistemas queda el enlace de descarga. Genera con servicios de pago por internet: la tarjeta lo avisa.
 */
import { spawn } from "node:child_process";
import { existsSync, readlinkSync } from "node:fs";
import path from "node:path";
import { crearInstalador, type EstadoInstalacion } from "./instalar-craft";
import { SISTEMA } from "./plataforma";
import { dirDatos, ESTUDIO } from "./rutas";

export const ARTCRAFT = {
  id: "artcraft",
  nombre: "ArtCraft",
  version: "0.41.1",
  archivo: "artcraft-0.41.1-linux-x86_64.tar.gz",
  sha256: "149f9748ea33553177c021e1ade47a195fad25b881129d4178fe5bd922a94eb4",
  mb: 49,
} as const;

export const paginaArtcraft = `https://github.com/storytold/artcraft/releases/tag/artcraft-v${ARTCRAFT.version}`;

export const ARTCRAFT_INSTALABLE = SISTEMA === "linux" && process.arch === "x64";

const dir = () => path.join(ESTUDIO, ARTCRAFT.id);
export const programaArtcraft = () => path.join(dir(), "actual", "bin", "artcraft");

/** La versión sale del nombre de la carpeta a la que apunta `actual` (el programa no tiene `--version`). */
export function versionDeCarpeta(destino: string): string | null {
  return /artcraft-(\d+\.\d+\.\d+)-linux/.exec(path.basename(destino))?.[1] ?? null;
}

/** «ArtCraft 0.41.1» o null. */
export function versionArtcraft(): string | null {
  if (!ARTCRAFT_INSTALABLE || !existsSync(programaArtcraft())) return null;
  const v = versionDeCarpeta(readlinkSync(path.join(dir(), "actual")));
  return v ? `${ARTCRAFT.nombre} ${v}` : null;
}

const g = globalThis as unknown as { __artcraft?: ReturnType<typeof crearInstalador> };
const instalador = () =>
  (g.__artcraft ??= crearInstalador({
    app: ARTCRAFT.id,
    version: ARTCRAFT.version,
    base: `https://github.com/storytold/artcraft/releases/download/artcraft-v${ARTCRAFT.version}`,
    archivo: ARTCRAFT.archivo,
    sha256: ARTCRAFT.sha256,
    raiz: `artcraft-${ARTCRAFT.version}-linux-x86_64`,
    verificar: async () => versionArtcraft(),
  }));

export const instalacionArtcraft = (): EstadoInstalacion | null => (ARTCRAFT_INSTALABLE ? instalador().estado() : null);

export function instalarArtcraft(): EstadoInstalacion {
  if (!ARTCRAFT_INSTALABLE) throw new Error("Geeper sólo instala ArtCraft en Linux: descárgalo desde su página.");
  return instalador().iniciar();
}

/** Abre el programa en su propia ventana, sin atarlo a Geeper. */
export function abrirArtcraft(): void {
  if (!versionArtcraft()) throw new Error("ArtCraft no está instalada.");
  const hijo = spawn(programaArtcraft(), [], { cwd: dirDatos(), detached: true, stdio: "ignore" });
  hijo.on("error", () => {});
  hijo.unref();
}
