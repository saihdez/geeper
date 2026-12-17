/**
 * Qué Geeper es éste, para distinguirlos cuando hay varios en la misma PC (la app de Windows, la de Linux y
 * Geeper en vivo desde el repo): se muestra junto al nombre y en el título de la ventana. En la web, nada.
 */
import { existsSync } from "node:fs";
import path from "node:path";

export type DondeCorre = "windows" | "mac" | "linux" | "en-vivo";

export function dondeCorre(
  env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
  plataforma: NodeJS.Platform = process.platform,
  esRepo: (dir: string) => boolean = (dir) => existsSync(path.join(dir, ".git")),
): DondeCorre | null {
  if (env.NEXT_PUBLIC_GEEPER_WEB === "1") return null;
  // Geeper en vivo arranca con el entorno de la app (scripts/en-vivo.ts) pero desde el repo.
  if (env.GEEPER_ESCRITORIO !== "1" || (env.GEEPER_REPO && esRepo(env.GEEPER_REPO))) return "en-vivo";
  return plataforma === "win32" ? "windows" : plataforma === "darwin" ? "mac" : "linux";
}

/** Lo que se lee: el nombre del sistema (igual en cualquier idioma) o «En vivo» traducido. */
export function nombreDondeCorre(d: DondeCorre, enVivo: string): string {
  return { windows: "Windows", mac: "Mac", linux: "Linux", "en-vivo": enVivo }[d];
}
