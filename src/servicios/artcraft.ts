/**
 * ArtCraft (github.com/storytold/artcraft, MIT o Apache-2.0) en Media: imagen y video con IA, con lienzo y
 * escenas 3D. No tiene versión para el navegador ni CLI, y sus releases usan otra etiqueta que las apps
 * Craft, así que va aparte: Geeper instala el tarball oficial de Linux de la versión fijada, verificado con
 * la suma SHA-256 fijada aquí, y lo abre en su propia ventana (usa WebKitGTK 4.1 del sistema). En otros
 * sistemas queda el enlace de descarga.
 *
 * No genera con su nube de pago: al abrirlo desde Geeper queda hablándole a esta PC (`artcraft-motor/`), y
 * cada imagen o video que pide entra a la cola de Geeper y sale de los modelos locales, sin costo.
 */
import { existsSync, readlinkSync } from "node:fs";
import { apuntarAGeeper, dejarSesion, permitirArchivosLocales } from "./artcraft-motor/perfil";
import { abrirPuertaArtcraft } from "./artcraft-motor/puerta";
import path from "node:path";
import { crearInstalador, type EstadoInstalacion } from "@/lib/instalar-craft";
import { SISTEMA } from "@/lib/plataforma";
import { dirDatos, ESTUDIO } from "@/lib/rutas";
import { abrirPrograma, type Apertura, type Donde } from "@/lib/ventana-integrada";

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

/** Carpetas donde GStreamer busca sus piezas en Linux (Debian/Ubuntu, Fedora, Arch). */
const DIRS_GSTREAMER = ["/usr/lib/x86_64-linux-gnu/gstreamer-1.0", "/usr/lib64/gstreamer-1.0", "/usr/lib/gstreamer-1.0"];
export const COMANDO_DECODIFICADOR = "sudo apt install -y gstreamer1.0-libav";

/**
 * ¿Le falta al sistema la pieza con que ArtCraft reproduce videos MP4 dentro de su ventana? Sin ella los
 * videos se generan y se descargan bien, pero en ArtCraft se ven en negro.
 */
export function faltaDecodificador(dirs: readonly string[] = DIRS_GSTREAMER): boolean {
  const hay = dirs.filter((d) => existsSync(d));
  return hay.length > 0 && !hay.some((d) => existsSync(path.join(d, "libgstlibav.so")));
}

/**
 * Deja a ArtCraft usando a Geeper de motor (la puerta abierta, su ajuste apuntando a esta PC, la sesión y
 * el permiso para ver los archivos de aquí) y lo abre dentro de Geeper o en su propia ventana.
 */
export async function abrirArtcraft(donde: Donde = "dentro"): Promise<Apertura> {
  if (!versionArtcraft()) throw new Error("ArtCraft no está instalada.");
  const puerta = await abrirPuertaArtcraft();
  // Si la atiende otra copia de Geeper, sirve igual. Si el puerto lo tiene otro programa, ArtCraft no podría generar.
  if (!puerta.abierta && !puerta.motivo.includes("otra copia de Geeper")) throw new Error(puerta.motivo);
  await apuntarAGeeper();
  await dejarSesion();
  await permitirArchivosLocales(programaArtcraft());
  return abrirPrograma({ id: ARTCRAFT.id, ruta: programaArtcraft(), cwd: dirDatos() }, donde);
}

/** Al arrancar Geeper: si ArtCraft está instalada, la puerta queda abierta por si la abren desde fuera. */
export async function prepararArtcraft(): Promise<void> {
  if (versionArtcraft()) await abrirPuertaArtcraft();
}
