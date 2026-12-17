/**
 * Cómo habla Geeper (en Windows o en Linux) con el servicio de ShadyAI, que corre en Linux
 * (scripts/shady/servidor.ts). En Windows la clave se lee de WSL con `wsl.exe` una vez y se guarda.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import { correr } from "../proceso";
import { leerPrivado } from "../redes/archivo-privado";
import { dirConfig } from "../redes/config";
import { PUERTO_SHADY, VERSION_SHADY } from "./texto";

const URL_SHADY = process.env.GEEPER_SHADY_URL ?? `http://127.0.0.1:${PUERTO_SHADY}`;
/** Dónde está el repo de Geeper dentro de Linux (para encender el servicio desde Windows). */
const REPO_LINUX = process.env.GEEPER_SHADY_REPO ?? "~/dev/dimerso/products/geeper";

let claveGuardada: string | null = null;

async function claveShady(): Promise<string | null> {
  if (claveGuardada) return claveGuardada;
  if (process.platform === "win32") {
    const r = await correr("wsl.exe", ["-e", "sh", "-c", 'cat "$HOME/.config/geeper/shady.token"'], { permitirFallo: true, timeout: 30_000, signal: null });
    claveGuardada = r.codigo === 0 ? r.stdout.trim() || null : null;
  } else {
    try {
      claveGuardada = leerPrivado(path.join(dirConfig(), "shady.token")).toString("utf8").trim() || null;
    } catch {
      claveGuardada = null;
    }
  }
  return claveGuardada;
}

export class ShadyApagado extends Error {
  constructor() {
    super("ShadyAI no está encendido en Linux.");
  }
}

/** Pasa un pedido al servicio. Lanza ShadyApagado si no contesta. */
export async function pedirAShady(ruta: string, init: { method: string; body?: string }): Promise<Response> {
  const clave = await claveShady();
  if (!clave) throw new ShadyApagado();
  try {
    const r = await fetch(`${URL_SHADY}${ruta}`, {
      method: init.method,
      body: init.body,
      headers: { "content-type": "application/json", "x-shady-token": clave },
      signal: AbortSignal.timeout(init.method === "POST" ? 360_000 : 30_000),
    });
    // La clave cambió (se borró el archivo): se vuelve a leer la próxima vez.
    if (r.status === 401) claveGuardada = null;
    return r;
  } catch (e) {
    if ((e as { cause?: { code?: string } })?.cause?.code === "ECONNREFUSED") throw new ShadyApagado();
    throw e;
  }
}

/**
 * Detiene el servicio viejo y lo vuelve a encender con el código de ahora. Una vez por versión del servicio
 * (VERSION_SHADY) en cada arranque de Geeper, para no entrar en una vuelta si algo falla. Quien llama comprueba antes que nada esté trabajando
 * (lo que trabajara igual seguiría solo al volver: servidor.ts retoma las tareas cortadas).
 */
let reiniciadoPara = 0;
export async function reiniciarShady(): Promise<boolean> {
  if (reiniciadoPara >= VERSION_SHADY) return false;
  reiniciadoPara = VERSION_SHADY;
  console.log(`ShadyAI: reinicio el servicio para ponerlo en la versión ${VERSION_SHADY}.`);
  const orden = "pkill -f 'scripts/shady/servidor.ts' || true";
  if (process.platform === "win32") await correr("wsl.exe", ["-e", "bash", "-lc", orden], { permitirFallo: true, timeout: 30_000, signal: null });
  else await correr("bash", ["-lc", orden], { permitirFallo: true, timeout: 30_000, signal: null });
  // Espera a que suelte el puerto antes de encender el nuevo.
  for (let i = 0; i < 15; i++) {
    try { await pedirAShady("/estado", { method: "GET" }); } catch { break; }
    await new Promise((r) => setTimeout(r, 500));
  }
  return encenderShady();
}

/** Enciende el servicio en Linux (en segundo plano) y espera hasta 30 s a que conteste. */
export async function encenderShady(): Promise<boolean> {
  const orden = `cd ${REPO_LINUX} && nohup pnpm run shady > ~/.local/share/shady/servicio.log 2>&1 &`;
  const previo = "mkdir -p ~/.local/share/shady && ";
  const p = process.platform === "win32"
    ? spawn("wsl.exe", ["-e", "bash", "-lc", previo + orden], { detached: true, stdio: "ignore", windowsHide: true })
    : spawn("bash", ["-lc", previo + orden], { detached: true, stdio: "ignore", windowsHide: true });
  p.unref();
  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    claveGuardada = null;
    try {
      const r = await pedirAShady("/estado", { method: "GET" });
      if (r.ok) return true;
    } catch {
      // Todavía arrancando.
    }
  }
  return false;
}
