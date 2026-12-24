/**
 * Cómo habla Geeper con el servicio de ShadyAI (scripts/shady/servidor.ts).
 * - En la app instalada (Windows, macOS o Linux) el servicio va dentro de la app como `shady.mjs` y corre con
 *   el Node de la app: no hacen falta WSL ni el repo.
 * - Desde el repo (Geeper en vivo) corre en Linux con `pnpm run shady`; desde Windows, por WSL, y la clave
 *   se lee de WSL con `wsl.exe` una vez y se guarda.
 */
import { spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { DEEPSEEK_LIBRE, ESPERA_DEEPSEEK } from "../llama-local";
import { postLargo } from "@/lib/post-largo";
import { correr } from "@/lib/proceso";
import { leerPrivado } from "../redes/archivo-privado";
import { dirConfig } from "../redes/config";
import { PUERTO_SHADY, PUERTO_SHADY_APP, VERSION_SHADY } from "./texto";

/** Dónde está el repo de Geeper dentro de Linux (para encender el servicio desde Windows). */
const REPO_LINUX = process.env.GEEPER_SHADY_REPO ?? "~/dev/dimerso/products/geeper";

let claveGuardada: string | null = null;

/**
 * El servicio empaquetado dentro de la app instalada, si se usa ése. En la PC de trabajo (donde está el repo,
 * también visto desde Windows por WSL) todos los Geeper usan el servicio del repo: el mismo ShadyAI, con los
 * repos y las cuentas de siempre, sin dos servicios peleando por la misma carpeta. En otra PC, el de la app.
 */
let propio: string | null | undefined;
let resolviendo: Promise<string | null> | null = null;
function servicioPropio(): Promise<string | null> {
  if (propio !== undefined) return Promise.resolve(propio);
  resolviendo ??= (async () => {
    const ruta = process.env.GEEPER_ESCRITORIO === "1" && process.env.GEEPER_REPO ? path.join(process.env.GEEPER_REPO, "shady.mjs") : null;
    propio = ruta && existsSync(ruta) && !(await hayRepo()) ? ruta : null;
    return propio;
  })();
  return resolviendo;
}

/** ¿Está en esta PC el repo de Geeper con el servicio? En Windows se mira dentro de WSL (si no hay WSL, no). */
async function hayRepo(): Promise<boolean> {
  const archivo = `${REPO_LINUX}/scripts/shady/servidor.ts`;
  try {
    if (process.platform === "win32") {
      const r = await correr("wsl.exe", ["-e", "sh", "-c", `test -f ${archivo.replace(/^~(?=\/|$)/, '"$HOME"')}`], { permitirFallo: true, timeout: 30_000, signal: null });
      return r.codigo === 0;
    }
    return existsSync(archivo.replace(/^~(?=\/|$)/, os.homedir()));
  } catch {
    return false;
  }
}

/** Donde el servicio guarda lo suyo (igual que servidor.ts): su registro y, en la app, el número de proceso. */
const DIR_SERVICIO = path.join(os.homedir(), ".local", "share", "shady");

/** Antes de v49 el resumen no indicaba si la integración terminó sin crear cambios. */
export function integradaSinCambios(id: string, repo: string): boolean {
  if (process.env.GEEPER_SHADY_URL || !/^[a-z0-9]{6,20}$/.test(id)) return false;
  try {
    const t = JSON.parse(readFileSync(path.join(DIR_SERVICIO, "tareas", id + ".json"), "utf8"));
    return t.id === id && t.repo === repo && t.estado === "integrada" &&
      /^[a-f0-9]{40,64}$/.test(t.base) && t.commitIntegrado === t.base;
  } catch {
    return false;
  }
}

const RUTA_PID = path.join(DIR_SERVICIO, "servicio.pid");

/** Dónde escucha el servicio: el de la app instalada usa su propio puerto (PUERTO_SHADY_APP). */
const urlShady = async () => process.env.GEEPER_SHADY_URL ?? `http://127.0.0.1:${(await servicioPropio()) ? PUERTO_SHADY_APP : PUERTO_SHADY}`;

async function claveShady(): Promise<string | null> {
  if (claveGuardada) return claveGuardada;
  if (process.platform === "win32" && !(await servicioPropio())) {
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
    super("ShadyAI no está encendido.");
  }
}

/** Pasa un pedido al servicio. Lanza ShadyApagado si no contesta. */
export async function pedirAShady(ruta: string, init: { method: string; body?: string; signal?: AbortSignal }): Promise<Response> {
  const clave = await claveShady();
  if (!clave) throw new ShadyApagado();
  const conTope = (ms: number) => AbortSignal.any([AbortSignal.timeout(ms), ...(init.signal ? [init.signal] : [])]);
  try {
    const url = `${await urlShady()}${ruta}`;
    const headers = { "content-type": "application/json", "x-shady-token": clave };
    let largo = false;
    if (ruta === "/charla" && init.method === "POST" && init.body?.includes(DEEPSEEK_LIBRE)) {
      try { largo = JSON.parse(init.body)?.motor === DEEPSEEK_LIBRE; } catch { /* El servicio valida el cuerpo. */ }
    }
    const r = largo ? await postLargo(url, {
      method: "POST", body: init.body!, headers, signal: conTope(ESPERA_DEEPSEEK + 60_000),
    }) : await fetch(url, {
      method: init.method,
      body: init.body,
      headers,
      signal: conTope(init.method === "POST" ? 360_000 : 30_000),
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
  if (await servicioPropio()) await apagarPropio();
  else {
    const orden = "pkill -f 'scripts/shady/servidor.ts' || true";
    if (process.platform === "win32") await correr("wsl.exe", ["-e", "bash", "-lc", orden], { permitirFallo: true, timeout: 30_000, signal: null });
    else await correr("bash", ["-lc", orden], { permitirFallo: true, timeout: 30_000, signal: null });
  }
  // Espera a que suelte el puerto antes de encender el nuevo.
  for (let i = 0; i < 15; i++) {
    try { await pedirAShady("/estado", { method: "GET" }); } catch { break; }
    await new Promise((r) => setTimeout(r, 500));
  }
  return encenderShady();
}

/** Apaga el servicio que encendió la app (por su número de proceso, que se anotó al encenderlo). */
async function apagarPropio(): Promise<void> {
  let pid = 0;
  try { pid = Number(readFileSync(RUTA_PID, "utf8").trim()); } catch { return; }
  if (!Number.isInteger(pid) || pid <= 0) return;
  if (process.platform === "win32") await correr("taskkill", ["/pid", String(pid), "/T", "/F"], { permitirFallo: true, timeout: 15_000, signal: null });
  else try { process.kill(pid); } catch { /* ya no estaba */ }
}

/** Arranca el servicio en segundo plano. Devuelve si el proceso ya terminó (si se cayó al arrancar). */
async function lanzar(): Promise<() => boolean> {
  const script = await servicioPropio();
  if (script) {
    // Con el Node de la app (Electron con ELECTRON_RUN_AS_NODE), separado: sigue si se cierra la ventana.
    mkdirSync(DIR_SERVICIO, { recursive: true });
    const log = openSync(path.join(DIR_SERVICIO, "servicio.log"), "w");
    const p = spawn(process.execPath, [script], { cwd: DIR_SERVICIO, env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", SHADY_PUERTO: String(PUERTO_SHADY_APP) }, detached: true, stdio: ["ignore", log, log], windowsHide: true });
    closeSync(log);
    let termino = false;
    p.on("exit", () => { termino = true; });
    p.on("error", () => { termino = true; });
    if (p.pid) writeFileSync(RUTA_PID, String(p.pid));
    p.unref();
    return () => termino;
  }
  const orden = `cd ${REPO_LINUX} && nohup pnpm run shady > ~/.local/share/shady/servicio.log 2>&1 &`;
  const previo = "mkdir -p ~/.local/share/shady && ";
  const p = process.platform === "win32"
    ? spawn("wsl.exe", ["-e", "bash", "-lc", previo + orden], { detached: true, stdio: "ignore", windowsHide: true })
    : spawn("bash", ["-lc", previo + orden], { detached: true, stdio: "ignore", windowsHide: true });
  p.unref();
  // El servicio queda en Linux, lejos de este proceso: sólo se sabe si contesta.
  return () => false;
}

/** El aviso cuando no enciende, según dónde corre. */
export function avisoNoEnciende(): string {
  return propio
    ? "No pude encender ShadyAI en esta computadora. Cierra Geeper, ábrelo otra vez y vuelve a probar."
    : "No pude encender ShadyAI en Linux. Revisa ~/.local/share/shady/servicio.log.";
}

/** Al primer arranque puede tardar (WSL que despierta, la PC ocupada): se espera hasta 90 s. */
const ESPERA_MAXIMA_S = 90;
let encendiendo: Promise<boolean> | null = null;

/**
 * Enciende el servicio en segundo plano y espera a que conteste. Si ya se está encendiendo (dos pestañas,
 * dos toques), espera al mismo arranque en vez de lanzar otro.
 */
export function encenderShady(): Promise<boolean> {
  encendiendo ??= (async () => {
    try {
      const termino = await lanzar();
      for (let i = 0; i < ESPERA_MAXIMA_S; i++) {
        await new Promise((r) => setTimeout(r, 1000));
        claveGuardada = null;
        try {
          const r = await pedirAShady("/estado", { method: "GET" });
          if (r.ok) return true;
        } catch {
          // Todavía arrancando.
        }
        if (termino()) return false;
      }
      return false;
    } finally {
      encendiendo = null;
    }
  })();
  return encendiendo;
}
