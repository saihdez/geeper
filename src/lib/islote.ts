/**
 * Islote: la isla del borde de arriba de la pantalla (música, trabajos de Geeper, calendario…). Es un programa aparte,
 * que vive en el escritorio de la persona. Su código está en `islote/` y va dentro del instalador de Geeper para cada sistema: al encenderla
 * se copia a su lugar, y si Geeper trae una más nueva, la reemplaza. En WSL no viene (la isla es la de Windows): ahí sólo se usa si ya está.
 */
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { datosLocales, lanzar, LUGAR, type Lugar } from "./explorador";
import { RECURSOS } from "./plataforma";
import { correr } from "./proceso";
import { ESTUDIO } from "./rutas";

/** Dónde queda instalado (función pura). */
export function lugarIslote(lugar: Lugar, datos: string, home: string): string {
  if (lugar === "windows") return path.win32.join(datos, "Islote", "Islote.exe");
  if (lugar === "wsl") return path.posix.join(datos, "Islote", "Islote.exe");
  return lugar === "mac" ? path.posix.join(home, "Applications", "Islote.app", "Contents", "MacOS", "Islote") : path.posix.join(home, ".local", "share", "Islote", "Islote");
}

/** La que trae este Geeper: su carpeta tiene el programa (en Mac, la app) y `version.txt`. */
const incluida = () => process.env.GEEPER_ISLOTE_INCLUIDA ?? (RECURSOS && LUGAR !== "wsl" ? path.join(RECURSOS, "islote") : null);
const versionIncluida = async () => { const d = incluida(); return d ? fs.readFile(path.join(d, "version.txt"), "utf8").catch(() => null) : null; };
const MARCA = path.join(ESTUDIO, "islote.version");

async function lugar(): Promise<string | null> {
  const enWindows = LUGAR === "windows" || LUGAR === "wsl";
  const datos = enWindows ? await datosLocales().catch(() => null) : "";
  return process.env.GEEPER_ISLOTE ?? (datos === null ? null : lugarIslote(LUGAR, datos, os.homedir()));
}

/** Copia al lado y cambia de un golpe: si algo falla a mitad, queda la que había. */
async function poner(destino: string, version: string): Promise<void> {
  // En Mac lo que se copia es la app entera.
  const [de, a] = LUGAR === "mac" ? [path.join(incluida()!, "Islote.app"), path.resolve(destino, "../../..")] : [path.join(incluida()!, path.basename(destino)), destino];
  const nueva = `${a}.nueva`;
  await fs.mkdir(path.dirname(a), { recursive: true });
  await fs.rm(nueva, { recursive: true, force: true });
  await fs.cp(de, nueva, { recursive: true });
  // Windows tarda un momento en soltar el programa que se acaba de cerrar.
  await fs.rm(a, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  await fs.rename(nueva, a);
  await fs.mkdir(path.dirname(MARCA), { recursive: true });
  await fs.writeFile(MARCA, version);
}

/** ¿Está abierto? Se le pregunta al sistema: también se abre y se cierra sin pasar por Geeper. */
async function abierto(programa: string): Promise<boolean> {
  const pregunta: [string, string[]] = programa.endsWith(".exe") ? ["tasklist.exe", ["/FI", "IMAGENAME eq Islote.exe", "/NH", "/FO", "CSV"]] : ["pgrep", ["-x", "Islote"]];
  return correr(...pregunta, { timeout: 10_000, signal: null }).then((r) => /islote\.exe|^\d+$/im.test(r.stdout), () => false);
}

/** `instalado`: está, o Geeper la trae y se pone sola al encenderla. */
export type EstadoIslote = { instalado: boolean; abierto: boolean };

export async function estadoIslote(): Promise<EstadoIslote> {
  const r = await lugar();
  const puesta = !!r && existsSync(r);
  return { instalado: puesta || (!!r && (await versionIncluida()) !== null), abierto: puesta && (await abierto(r)) };
}

async function esperarA(r: string, quiere: boolean, espera: number): Promise<boolean> {
  for (const limite = Date.now() + espera; Date.now() < limite; await new Promise((ok) => setTimeout(ok, 400))) {
    if ((await abierto(r)) === quiere) return true;
  }
  return false;
}

const NO_CERRO = "Islote no se cerró. Ciérralo desde sus Ajustes.";

/** Lo abre (o lo muestra, si ya estaba) o lo cierra, y espera a que el cambio se note. */
export async function pedirIslote(accion: "mostrar" | "apagar", espera = 12_000): Promise<EstadoIslote> {
  const r = await lugar();
  const version = await versionIncluida();
  if (!r || (!existsSync(r) && !version)) throw new Error("Islote no está instalado en esta computadora.");
  const quiere = accion === "mostrar";
  if (quiere && version && (!existsSync(r) || (await fs.readFile(MARCA, "utf8").catch(() => "")) !== version)) {
    if (existsSync(r) && (await abierto(r))) {
      await lanzar([r, ["--cerrar"]]);
      if (!(await esperarA(r, false, espera))) throw new Error(NO_CERRO);
    }
    await poner(r, version);
  }
  await lanzar([r, [quiere ? "--mostrar" : "--cerrar"]]);
  if (await esperarA(r, quiere, espera)) return { instalado: true, abierto: quiere };
  throw new Error(quiere ? "Islote no se abrió. Ábrelo tú desde el menú de tu computadora." : NO_CERRO);
}
