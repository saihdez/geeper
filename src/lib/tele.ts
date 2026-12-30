/**
 * La tele virtual de esta computadora (un Google TV). Geeper la instala en Windows, Linux y Mac (`tele-emulador.ts`)
 * y se ve en el navegador, en `/tv/tele`. Si en Linux está el comando `~/.local/bin/tele`, se usa ese con su propia página.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { correr } from "./proceso";
import { abrirTele, borrarTele, cerrarTele, ESTE_EQUIPO, estadoInstalacion, instalarTele, teleAbierta, teleInstalada, type Instalacion } from "./tele-emulador";

/** La página de Geeper que muestra la tele que él instala (`tele-ver.ts`). */
export const PAGINA_TELE = "/tv/tele";
export const URL_TELE = "http://localhost:8010/tele.html#completa";

const comando = () => process.env.GEEPER_TELE ?? path.join(os.homedir(), ".local", "bin", "tele");

export function hayTele(): boolean {
  return process.platform === "linux" && fs.existsSync(comando());
}

export type Encendido = { ok: true; url: string | null } | { ok: false; motivo: "memoria" | "virtualizacion" | "fallo" };

/** La enciende si está apagada y espera a que su página responda (Android sigue arrancando detrás). */
export async function encenderTele(responde = paginaResponde, espera = 45_000): Promise<Encendido> {
  if (laPoneGeeper()) {
    const motivo = teleInstalada() ? await abrirTele() : "fallo";
    return motivo ? { ok: false, motivo } : { ok: true, url: PAGINA_TELE };
  }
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

/** El comando de Linux manda; si no está, la tele es la que instala Geeper. */
const laPoneGeeper = () => ESTE_EQUIPO !== null && !hayTele();
const segun = (salio: boolean): Encendido => (salio ? { ok: true, url: null } : { ok: false, motivo: "fallo" });

/** `url`: la página donde se ve. `instalacion`: sólo donde Geeper la sabe instalar. */
export type EstadoTele = { instalada: boolean; encendida: boolean; url: string; instalacion: Instalacion | null };

export async function estadoTele(): Promise<EstadoTele> {
  if (laPoneGeeper()) {
    const instalada = teleInstalada();
    return { instalada, encendida: instalada && (await teleAbierta()), url: PAGINA_TELE, instalacion: estadoInstalacion() };
  }
  const instalada = hayTele();
  const encendida = instalada && await correr(comando(), ["estado"], { timeout: 10_000, signal: null }).then((r) => /^tele: active\b/m.test(r.stdout), () => false);
  return { instalada, encendida, url: URL_TELE, instalacion: null };
}

export async function apagarTele(): Promise<Encendido> {
  if (laPoneGeeper()) return segun(await cerrarTele());
  if (!hayTele()) return { ok: false, motivo: "fallo" };
  await correr(comando(), ["apagar"], { timeout: 60_000, signal: null }).catch(() => undefined);
  return (await estadoTele()).encendida ? { ok: false, motivo: "fallo" } : { ok: true, url: URL_TELE };
}

/** Empieza a bajarla y vuelve enseguida; el avance va en `estadoTele`. */
export function instalarLaTele(): Encendido {
  if (!laPoneGeeper()) return segun(false);
  instalarTele();
  return segun(true);
}

/** La borra con lo que la persona instaló en ella. */
export async function quitarTele(): Promise<Encendido> {
  return segun(laPoneGeeper() && (await borrarTele()));
}

async function paginaResponde(): Promise<boolean> {
  return fetch(URL_TELE, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false);
}
