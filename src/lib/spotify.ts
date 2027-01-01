/**
 * La tarjeta de Spotify en Apps: abre el programa oficial si está instalado. Geeper no lo baja ni lo actualiza
 * (eso lo hace Spotify), no toca su música ni conoce la cuenta de la persona.
 */
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { datosLocales, lanzar, LUGAR, type Lugar } from "./explorador";

export const PAGINA_SPOTIFY = "https://www.spotify.com/download/";

/** Dónde queda el programa oficial según el sistema (función pura). `local`: %LOCALAPPDATA% en Windows. */
export function lugaresSpotify(lugar: Lugar, casa: string, local: string): string[] {
  if (lugar === "mac") return ["/Applications/Spotify.app", path.posix.join(casa, "Applications", "Spotify.app")];
  if (lugar === "linux") return ["/usr/bin/spotify", "/snap/bin/spotify", "/var/lib/flatpak/exports/bin/com.spotify.Client", path.posix.join(casa, ".local/share/flatpak/exports/bin/com.spotify.Client")];
  const p = lugar === "windows" ? path.win32 : path.posix;
  // El instalador normal y el de la Tienda de Microsoft.
  return [p.join(local, "..", "Roaming", "Spotify", "Spotify.exe"), p.join(local, "Microsoft", "WindowsApps", "Spotify.exe")];
}

export async function rutaSpotify(): Promise<string | null> {
  const local = LUGAR === "windows" || LUGAR === "wsl" ? await datosLocales().catch(() => null) : "";
  return local === null ? null : (lugaresSpotify(LUGAR, os.homedir(), local).find((r) => existsSync(r)) ?? null);
}

export async function abrirSpotify(): Promise<void> {
  const ruta = await rutaSpotify();
  if (!ruta) throw new Error("Spotify no está instalado en esta computadora.");
  await lanzar(LUGAR === "mac" ? ["open", ["-a", ruta]] : [ruta, []]);
}
