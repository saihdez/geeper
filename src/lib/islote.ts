/**
 * Islote: la isla del borde de arriba de la pantalla (música, trabajos de Geeper, calendario…). Es un programa aparte,
 * que vive en el escritorio de la persona: aquí sólo se enciende, se muestra o se apaga. Sin él instalado, Geeper no la menciona.
 */
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { datosLocales, lanzar, LUGAR, type Lugar } from "./explorador";
import { correr } from "./proceso";

/** Dónde queda instalado (función pura). */
export function lugarIslote(lugar: Lugar, datos: string, home: string): string {
  if (lugar === "windows") return path.win32.join(datos, "Islote", "Islote.exe");
  if (lugar === "wsl") return path.posix.join(datos, "Islote", "Islote.exe");
  return lugar === "mac" ? "/Applications/Islote.app/Contents/MacOS/Islote" : path.posix.join(home, ".local", "share", "Islote", "Islote");
}

async function ruta(): Promise<string | null> {
  const enWindows = LUGAR === "windows" || LUGAR === "wsl";
  const datos = enWindows ? await datosLocales().catch(() => null) : "";
  const r = process.env.GEEPER_ISLOTE ?? (datos === null ? null : lugarIslote(LUGAR, datos, os.homedir()));
  return r && existsSync(r) ? r : null;
}

/** ¿Está abierto? Se le pregunta al sistema: también se abre y se cierra sin pasar por Geeper. */
async function abierto(programa: string): Promise<boolean> {
  const pregunta: [string, string[]] = programa.endsWith(".exe") ? ["tasklist.exe", ["/FI", "IMAGENAME eq Islote.exe", "/NH", "/FO", "CSV"]] : ["pgrep", ["-x", "Islote"]];
  return correr(...pregunta, { timeout: 10_000, signal: null }).then((r) => /islote\.exe|^\d+$/im.test(r.stdout), () => false);
}

export type EstadoIslote = { instalado: boolean; abierto: boolean };

export async function estadoIslote(): Promise<EstadoIslote> {
  const r = await ruta();
  return { instalado: r !== null, abierto: r !== null && (await abierto(r)) };
}

/** Lo abre (o lo muestra, si ya estaba) o lo cierra, y espera a que el cambio se note. */
export async function pedirIslote(accion: "mostrar" | "apagar", espera = 12_000): Promise<EstadoIslote> {
  const r = await ruta();
  if (!r) throw new Error("Islote no está instalado en esta computadora.");
  const quiere = accion === "mostrar";
  await lanzar([r, [quiere ? "--mostrar" : "--cerrar"]]);
  for (const limite = Date.now() + espera; Date.now() < limite; await new Promise((ok) => setTimeout(ok, 400))) {
    if ((await abierto(r)) === quiere) return { instalado: true, abierto: quiere };
  }
  throw new Error(quiere ? "Islote no se abrió. Ábrelo tú desde el menú de tu computadora." : "Islote no se cerró. Ciérralo desde sus Ajustes.");
}
