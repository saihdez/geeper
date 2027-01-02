/**
 * Con qué navegador se abre lo que sale de Geeper para la persona (docs/DECISIONES.md §160): los sitios de
 * internet, en Zen (zen-browser.app, MPL-2.0) si está instalado; si no está o no abre, en el del sistema.
 *
 * Las páginas propias (las apps Craft de este equipo y Geeper en la web) van siempre al del sistema: usan
 * abrir y guardar archivos y la red local como en Chrome, y Zen, que es Firefox, no trae lo primero.
 * Geeper no instala Zen ni cambia el navegador predeterminado del equipo.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ORIGEN_WEB_POR_DEFECTO } from "../src/lib/web";
import { abrirFuera, esDeGeeper } from "./reglas";

type Entorno = Record<string, string | undefined>;

/** Dónde puede estar Zen en cada sistema (función pura). */
export function lugaresZen(plataforma: NodeJS.Platform, casa: string, env: Entorno): string[] {
  if (plataforma === "darwin") return ["/Applications/Zen.app", path.posix.join(casa, "Applications/Zen.app")];
  if (plataforma === "win32") {
    return [env.ProgramFiles, env["ProgramFiles(x86)"], env.LOCALAPPDATA, env.LOCALAPPDATA && path.win32.join(env.LOCALAPPDATA, "Programs")]
      .filter((d): d is string => !!d)
      .map((d) => path.win32.join(d, "Zen Browser", "zen.exe"));
  }
  return [
    path.posix.join(casa, ".local/bin/zen"), path.posix.join(casa, ".local/share/flatpak/exports/bin/app.zen_browser.zen"),
    "/var/lib/flatpak/exports/bin/app.zen_browser.zen", "/usr/bin/zen-browser", "/opt/zen/zen", "/opt/zen-browser/zen",
  ];
}

/** ¿Este destino va a Zen? Sólo sitios de internet, nunca las páginas propias de Geeper. */
export function vaAZen(base: string, destino: string): boolean {
  return abrirFuera(destino) && !esDeGeeper(base, destino) && !esDeGeeper(process.env.GEEPER_WEB_ORIGEN ?? ORIGEN_WEB_POR_DEFECTO, destino);
}

/** Programa y argumentos para abrir `destino` en Zen, sin shell de por medio. */
export function comandoZen(plataforma: NodeJS.Platform, zen: string, destino: string): [string, string[]] {
  // La dirección ya interpretada empieza siempre por http(s): no puede pasar por una opción del programa.
  const url = new URL(destino).href;
  return plataforma === "darwin" ? ["/usr/bin/open", ["-a", zen, url]] : [zen, [url]];
}

/** Abre `destino` fuera de Geeper: en Zen si corresponde y está; si no, con `delSistema`. */
export function abrirParaPersona(
  base: string,
  destino: string,
  delSistema: (url: string) => void,
  op: { plataforma?: NodeJS.Platform; casa: string; env?: Entorno; existe?: (ruta: string) => boolean; lanzar?: typeof spawn },
): void {
  if (!abrirFuera(destino)) return;
  const plataforma = op.plataforma ?? process.platform;
  const zen = vaAZen(base, destino) ? lugaresZen(plataforma, op.casa, op.env ?? process.env).find(op.existe ?? fs.existsSync) : undefined;
  if (!zen) return delSistema(destino);
  let usado = false;
  const respaldo = () => {
    if (!usado) delSistema(destino);
    usado = true;
  };
  const [programa, args] = comandoZen(plataforma, zen, destino);
  const hijo = (op.lanzar ?? spawn)(programa, args, { detached: true, stdio: "ignore" });
  hijo.on("error", respaldo);
  // `open` avisa enseguida si no pudo. En Windows y Linux el proceso es Zen mismo: cómo termine no dice nada.
  if (plataforma === "darwin") hijo.on("exit", (codigo) => codigo && respaldo());
  hijo.unref();
}
