/**
 * Obscura (github.com/h4ckf0r0day/obscura, Apache-2.0): navegador liviano, sin Chromium, para LEER páginas.
 * Es el primero que se prueba en `marca-web.ts`; si falla, sigue Chrome. No se usa para lo que se ve o se
 * graba (demos, portadas, juegos, render): ahí deforma, se cuelga o no tiene WebGL (docs/DECISIONES.md §161).
 *
 * Se instala solo la primera vez que hace falta: el archivo oficial de la versión fijada, con su SHA-256 en
 * el código. Es la edición normal, no la «stealth»: Geeper no se disfraza ante las páginas que lee.
 * GEEPER_OBSCURA=no lo apaga; GEEPER_OBSCURA=<ruta> usa otro ejecutable.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Browser } from "playwright-core";
import { crearInstalador } from "./instalar-craft";
import { exe, SISTEMA, type Sistema } from "./plataforma";
import { correr } from "./proceso";
import { ESTUDIO } from "./rutas";

export const OBSCURA_VERSION = "0.3.0";
const APAGADO = process.env.GEEPER_OBSCURA === "no";
export const OBSCURA_BIN = (!APAGADO && process.env.GEEPER_OBSCURA) || path.join(ESTUDIO, "obscura", "actual", exe("obscura"));

/** Archivo oficial y su SHA-256 para cada equipo (función pura); null si no hay. Linux arm64 no lo admite el instalador. */
export function archivoObscura(sistema: Sistema, arq: string): { archivo: string; sha256: string; extraer: "tar" | "zip" } | null {
  if (sistema === "windows") return { archivo: "obscura-x86_64-windows.zip", sha256: "953de759aef7839876a03423cd905d64ad79a334be28bce4bc1cec642acea579", extraer: "zip" };
  if (sistema === "mac" && arq === "arm64") return { archivo: "obscura-aarch64-macos.tar.gz", sha256: "74a613f48712f0d2668599d71819db5087e86e23617b4f4c4fbb498d71d606c8", extraer: "tar" };
  if (sistema === "mac") return { archivo: "obscura-x86_64-macos.tar.gz", sha256: "5f3f756a7c8f576179527db4f748bc995a9e1239851e52d192dde985e17b35ec", extraer: "tar" };
  if (arq === "x64") return { archivo: "obscura-x86_64-linux.tar.gz", sha256: "ec768f4ebe0148c32985e62114397a86974691e9f0364d14b24057aab4df1bdd", extraer: "tar" };
  return null;
}

export async function versionObscura(): Promise<string | null> {
  if (APAGADO) return null;
  try {
    const r = await correr(OBSCURA_BIN, ["--version"], { permitirFallo: true, timeout: 20_000 });
    return r.codigo === 0 ? r.stdout.trim() : null;
  } catch {
    return null;
  }
}

const g = globalThis as unknown as { __instaladorObscura?: ReturnType<typeof crearInstalador> | null };
function instalador() {
  if (g.__instaladorObscura !== undefined) return g.__instaladorObscura;
  const a = archivoObscura(SISTEMA, process.arch);
  return (g.__instaladorObscura = a
    ? crearInstalador({
        app: "obscura",
        version: OBSCURA_VERSION,
        base: `https://github.com/h4ckf0r0day/obscura/releases/download/v${OBSCURA_VERSION}`,
        ...a,
        raiz: "",
        verificar: versionObscura,
      })
    : null);
}

/** Lo instala si falta (~70 MB) y espera. Lanza un error si no se pudo. */
export async function instalarObscura(): Promise<void> {
  if ((await versionObscura())?.includes(OBSCURA_VERSION)) return;
  const i = instalador();
  if (!i) throw new Error("Obscura no tiene instalación automática para este equipo.");
  const e = await i.esperar();
  if (e.fase !== "lista") throw new Error(e.detalle);
}

/**
 * ¿Se puede usar ahora? Si falta, empieza a instalarlo. Con `esperar` (no hay otro navegador) aguarda a que
 * termine; si no, esta vez se usa Chrome y la próxima ya estará.
 */
export async function obscuraListo(op: { esperar: boolean }): Promise<boolean> {
  if (APAGADO) return false;
  const esta = fs.existsSync(OBSCURA_BIN);
  // Las pruebas no bajan programas; con una ruta propia, la persona se encarga.
  if (process.env.VITEST || process.env.GEEPER_OBSCURA) return esta;
  if (esta && fs.existsSync(path.join(ESTUDIO, "obscura", OBSCURA_VERSION))) return true;
  // Falta, o Geeper pasó a otra versión: se baja; mientras tanto sirve la que haya.
  const lista = instalarObscura().then(() => true, () => false);
  return esta || (op.esperar ? lista : false);
}

export interface ObscuraAbierto {
  nav: Browser;
  cerrar(): void;
}

const ARRANQUE_MS = 10_000;

/** Lo enciende en un puerto libre de este equipo, con clave propia, y se conecta. Hay que llamar a `cerrar`. */
export async function abrirObscura(): Promise<ObscuraAbierto> {
  const pw = await import("playwright-core");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-obscura-"));
  const aviso = path.join(tmp, "listo.json");
  const clave = randomBytes(32).toString("hex");
  const env: NodeJS.ProcessEnv = { ...process.env, OBSCURA_CDP_TOKEN: clave };
  // Su bloqueo de direcciones privadas queda siempre puesto, diga lo que diga el entorno.
  delete env.OBSCURA_ALLOW_PRIVATE_NETWORK;
  const hijo: ChildProcess = spawn(OBSCURA_BIN, ["serve", "--host", "127.0.0.1", "--port", "0", "--ready-file", aviso, "--quiet"], { env, stdio: "ignore", windowsHide: true });
  let fallo: Error | null = null;
  hijo.on("error", (e) => (fallo = e));
  const matar = () => void hijo.kill("SIGKILL");
  process.once("exit", matar);
  const cerrar = () => {
    process.off("exit", matar);
    matar();
  };
  try {
    const hasta = Date.now() + ARRANQUE_MS;
    while (!fs.existsSync(aviso)) {
      if (fallo) throw fallo;
      if (hijo.exitCode !== null || hijo.signalCode !== null) throw new Error("Obscura se cerró al arrancar");
      if (Date.now() > hasta) throw new Error("Obscura no arrancó a tiempo");
      await new Promise((r) => setTimeout(r, 20));
    }
    const { port, websocket_path: ruta } = JSON.parse(fs.readFileSync(aviso, "utf8")) as { port: number; websocket_path: string };
    const nav = await pw.chromium.connectOverCDP(`ws://127.0.0.1:${port}${ruta}`, { headers: { Authorization: `Bearer ${clave}` }, timeout: ARRANQUE_MS });
    return { nav, cerrar };
  } catch (e) {
    cerrar();
    throw e;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
