/**
 * Lo que el menú «…» de cada app de Apps hace en la computadora: mostrar su carpeta, ponerle un acceso directo
 * en el escritorio y desinstalarla. Sólo para el servidor y sólo desde esta PC (`SOLO_PC`).
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { ARTCRAFT, instalacionArtcraft } from "./artcraft";
import { AVNAC, instalacionAvnac } from "@/lib/avnac";
import { instalacionEscritorio } from "@/lib/craft-escritorio";
import { APPS_CRAFT, instalacionWeb } from "@/lib/craft-web";
import { iconoApp } from "@/lib/iconos-apps";
import { esWsl, SISTEMA } from "@/lib/plataforma";
import { correr } from "@/lib/proceso";
import { ESTUDIO } from "@/lib/rutas";
import { cerrarIntegrada, ventanaAbierta } from "@/lib/ventana-integrada";

export interface AppInstalable { id: string; nombre: string; dir: string; instalando: boolean }

const FASES = ["descargando", "verificando", "descomprimiendo"];

/** La app `id` y su carpeta, o null si Apps no la conoce. */
export function appInstalable(id: string): AppInstalable | null {
  const con = (nombre: string, carpeta: string, e: { fase: string } | null): AppInstalable => ({ id, nombre, dir: path.join(ESTUDIO, carpeta), instalando: !!e && FASES.includes(e.fase) });
  if (id === AVNAC.id) return con(AVNAC.nombre, "avnac-studio", instalacionAvnac());
  if (id === ARTCRAFT.id) return con(ARTCRAFT.nombre, "artcraft", instalacionArtcraft());
  const a = APPS_CRAFT.find((x) => x.app === id);
  if (!a) return null;
  return a.soloEscritorio ? con(a.nombre, `${id}-escritorio`, instalacionEscritorio(a)) : con(a.nombre, `${id}-web`, instalacionWeb(a));
}

const instalada = (a: AppInstalable) => existsSync(path.join(a.dir, "actual")) || (a.id === AVNAC.id && SISTEMA === "windows" && existsSync(a.dir));

/** Abre la carpeta de la app en el Explorador (WSL y Windows), Finder o el gestor de archivos. */
export async function mostrarCarpeta(a: AppInstalable): Promise<void> {
  if (!instalada(a)) throw new Error(`${a.nombre} no está instalada.`);
  let cmd = "xdg-open";
  let ruta = a.dir;
  if (esWsl()) {
    cmd = "explorer.exe";
    ruta = (await correr("wslpath", ["-w", a.dir])).stdout.trim();
  } else if (SISTEMA === "windows") cmd = "explorer.exe";
  else if (SISTEMA === "mac") cmd = "open";
  await new Promise<void>((ok, mal) => {
    const h = spawn(cmd, [ruta], { detached: true, stdio: "ignore", windowsHide: false });
    h.once("error", () => mal(new Error("No se pudo abrir el explorador de archivos en esta computadora.")));
    h.once("spawn", () => (h.unref(), ok()));
  });
}

/** Lo que se borra al desinstalar: el enlace `actual`, las versiones y lo que quedó a medias. Lo demás (`datos`…) se conserva. */
export const seBorra = (nombre: string): boolean => nombre === "actual" || nombre === "version.txt" || /^\d+\.\d+/.test(nombre) || nombre.startsWith(".instalando-");

/** Quita el programa. Los archivos y ajustes que la persona creó con él no se tocan. */
export async function desinstalar(a: AppInstalable): Promise<void> {
  if (a.id === AVNAC.id && SISTEMA === "windows") throw new Error("Avnac Studio se quita desde Configuración de Windows → Aplicaciones.");
  if (a.instalando) throw new Error(`${a.nombre} se está instalando. Espera a que termine.`);
  if (ventanaAbierta(a.id)) throw new Error(`${a.nombre} está abierto. Ciérralo y vuelve a intentar.`);
  cerrarIntegrada(a.id);
  const nombres = (await fs.readdir(a.dir).catch(() => [] as string[])).filter(seBorra);
  // Primero el enlace: si algo falla después, la app ya no figura como instalada a medias.
  for (const n of nombres.sort((x, y) => Number(y === "actual") - Number(x === "actual"))) {
    await fs.rm(path.join(a.dir, n), { recursive: true, force: true });
  }
}

/** Un .ico de Windows con el PNG adentro (función pura). El ancho y el alto salen del PNG; 0 quiere decir 256 o más. */
export function pngAIco(png: Buffer): Buffer {
  const lado = (n: number) => (n >= 256 ? 0 : n);
  const cab = Buffer.alloc(22);
  cab.writeUInt16LE(1, 2);
  cab.writeUInt16LE(1, 4);
  cab.writeUInt8(lado(png.readUInt32BE(16)), 6);
  cab.writeUInt8(lado(png.readUInt32BE(20)), 7);
  cab.writeUInt16LE(1, 10);
  cab.writeUInt16LE(32, 12);
  cab.writeUInt32LE(png.length, 14);
  cab.writeUInt32LE(22, 18);
  return Buffer.concat([cab, png]);
}

const ps = (t: string) => `'${t.replace(/'/g, "''")}'`;

/** Las órdenes de PowerShell que crean el acceso directo y escriben dónde quedó (función pura). */
export function guionAcceso(o: { nombre: string; programa: string; args: string; icono: string | null }): string {
  return [
    "$ErrorActionPreference='Stop'",
    "[Console]::OutputEncoding=[Text.Encoding]::UTF8",
    `$r=Join-Path ([Environment]::GetFolderPath('Desktop')) ${ps(`${o.nombre}.lnk`)}`,
    "$l=(New-Object -ComObject WScript.Shell).CreateShortcut($r)",
    `$l.TargetPath=${ps(o.programa)}`,
    `$l.Arguments=${ps(o.args)}`,
    ...(o.icono ? [`$l.IconLocation=${ps(`${o.icono},0`)}`] : []),
    "$l.Save()",
    "$r",
  ].join("; ");
}

/**
 * Pone en el escritorio de Windows un acceso directo que abre la app en Geeper (y enciende Geeper en vivo si
 * está apagado). Sólo en WSL con el repo: la app empaquetada no tiene cómo recibir qué app abrir.
 */
export async function accesoDirecto(a: AppInstalable): Promise<void> {
  if (!instalada(a)) throw new Error(`${a.nombre} no está instalada.`);
  const guion = path.join(process.env.GEEPER_REPO ?? process.cwd(), "scripts", "escritorio", "en-vivo.sh");
  const distro = process.env.WSL_DISTRO_NAME;
  if (!esWsl() || !distro || !existsSync(guion)) throw new Error("En esta computadora todavía no se pueden crear accesos directos.");
  const png = await iconoApp(a.id).catch(() => null);
  let icono: string | null = null;
  if (png) {
    const base = (await correr("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "[Console]::OutputEncoding=[Text.Encoding]::UTF8; $env:APPDATA"], { timeout: 30_000 })).stdout.trim();
    const dir = path.join((await correr("wslpath", ["-u", base])).stdout.trim(), "Geeper", "iconos-apps");
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, `${a.id}.ico`), pngAIco(png));
    icono = `${base}\\Geeper\\iconos-apps\\${a.id}.ico`;
  }
  const orden = guionAcceso({ nombre: a.nombre, programa: "C:\\Program Files\\WSL\\wslg.exe", args: `-d ${distro} --cd ~ -- ${guion} abrir /media/${a.id}`, icono });
  const r = await correr("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", orden], { permitirFallo: true, timeout: 60_000 });
  if (r.codigo !== 0) throw new Error("Windows no dejó crear el acceso directo en el escritorio.");
}
