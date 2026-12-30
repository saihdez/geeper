/**
 * La tele virtual de esta PC (un Google TV). En Linux se ve en el navegador y no viene con Geeper: es el comando
 * `~/.local/bin/tele`, y sin él Geeper no la menciona. En una Mac con Apple Silicon la instala Geeper (`tele-mac.ts`)
 * y se ve en su propia ventana.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { correr } from "./proceso";
import { apagarEnMac, encenderEnMac, encendidaEnMac, estadoInstalacion, instaladaEnMac, instalarTele, quitarDeMac, sirveEnEstaMac, type Instalacion } from "./tele-mac";

export const URL_TELE = "http://localhost:8010/tele.html#completa";

const comando = () => process.env.GEEPER_TELE ?? path.join(os.homedir(), ".local", "bin", "tele");

export function hayTele(): boolean {
  return process.platform === "linux" && fs.existsSync(comando());
}

export type Encendido = { ok: true; url: string | null } | { ok: false; motivo: "memoria" | "fallo" };

/** La enciende si está apagada y espera a que su página responda (Android sigue arrancando detrás). */
export async function encenderTele(responde = paginaResponde, espera = 15_000): Promise<Encendido> {
  if (sirveEnEstaMac()) return enMac(instaladaEnMac() && (await encenderEnMac()));
  if (!hayTele()) return { ok: false, motivo: "fallo" };
  let salida = "";
  let codigo: number | null = null;
  const p = spawn(comando(), ["encender"], { stdio: ["ignore", "pipe", "ignore"], windowsHide: true });
  p.stdout.on("data", (d) => { salida += d; });
  p.on("error", () => { codigo = 1; });
  p.on("close", (c) => { codigo = c ?? 1; });
  const limite = Date.now() + espera;
  while (Date.now() < limite) {
    if (codigo) return { ok: false, motivo: /poca memoria/i.test(salida) ? "memoria" : "fallo" };
    if (await responde()) return { ok: true, url: URL_TELE };
    await new Promise((r) => setTimeout(r, 300));
  }
  return { ok: false, motivo: "fallo" };
}

const enMac = (salio: boolean): Encendido => (salio ? { ok: true, url: null } : { ok: false, motivo: "fallo" });

/** `url`: la página donde se ve, o null si tiene su propia ventana. `instalacion`: sólo donde Geeper la sabe instalar. */
export type EstadoTele = { instalada: boolean; encendida: boolean; url: string | null; instalacion: Instalacion | null };

export async function estadoTele(): Promise<EstadoTele> {
  if (sirveEnEstaMac()) {
    const instalada = instaladaEnMac();
    return { instalada, encendida: instalada && (await encendidaEnMac()), url: null, instalacion: estadoInstalacion() };
  }
  const instalada = hayTele();
  const encendida = instalada && await correr(comando(), ["estado"], { timeout: 10_000, signal: null }).then((r) => /^tele: active\b/m.test(r.stdout), () => false);
  return { instalada, encendida, url: URL_TELE, instalacion: null };
}

export async function apagarTele(): Promise<Encendido> {
  if (sirveEnEstaMac()) return enMac(await apagarEnMac());
  if (!hayTele()) return { ok: false, motivo: "fallo" };
  await correr(comando(), ["apagar"], { timeout: 60_000, signal: null }).catch(() => undefined);
  return (await estadoTele()).encendida ? { ok: false, motivo: "fallo" } : { ok: true, url: URL_TELE };
}

/** Sólo en Mac: empieza a bajarla y vuelve enseguida; el avance va en `estadoTele`. */
export function instalarLaTele(): Encendido {
  if (!sirveEnEstaMac()) return { ok: false, motivo: "fallo" };
  instalarTele();
  return enMac(true);
}

/** Sólo en Mac: la borra con lo que la persona instaló en ella. */
export async function quitarTele(): Promise<Encendido> {
  return enMac(sirveEnEstaMac() && (await quitarDeMac()));
}

async function paginaResponde(): Promise<boolean> {
  return fetch(URL_TELE, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false);
}
