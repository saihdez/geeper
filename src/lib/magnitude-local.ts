/**
 * Magnitude (magnitude.dev, Apache-2.0): motor de IA local que reparte los modelos grandes entre la tarjeta, la RAM y
 * el SSD. Corre modelos que no caben en la tarjeta (Qwen3.8 Flash Next 180B, GLM-5.3 Flash…) y, en una PC sin basalt
 * (la app de escritorio en Windows o Mac), es el motor rápido para los pedidos largos.
 *
 * Dos maneras de tenerlo, las dos sin costo:
 * - La persona abre la app de Magnitude (o `magnitude serve`): Geeper usa ese servicio tal cual y no lo cierra.
 * - Está instalado el CLI y no hay servicio: Geeper lo abre para el pedido y lo cierra después, con el candado de
 *   GPU ya tomado por quien llama (como basalt y llama.cpp).
 *
 * null = no se usó o falló: quien llama sigue con lo de siempre. `GEEPER_MAGNITUDE=0` lo apaga;
 * `GEEPER_MAGNITUDE_URL` apunta a otro servicio; `GEEPER_MAGNITUDE_MODELO` fija el modelo de «automático».
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/** El prefijo de los modelos de Magnitude en el selector; `magnitude:auto` = el más capaz que haya. */
export const PREFIJO_MAGNITUDE = "magnitude:";
export const MAGNITUDE_AUTO = `${PREFIJO_MAGNITUDE}auto`;
/** Desde cuántos caracteres de pedido compensa esperar la carga (igual que basalt). */
export const LARGO_PARA_MAGNITUDE = 6000;
/** Un servicio que se abre y carga un modelo no responde en menos que esto. */
const TOPE_MINIMO_MS = 300_000;
/** La primera carga de un modelo ajusta los kernels a la tarjeta: con un modelo elegido a mano se le da tiempo. */
const TOPE_ELEGIDO_MS = 1_800_000;
// De más capaz a menos; lo demás va después, en el orden en que lo lista Magnitude.
const PREFERIDOS = [/deepseek-v4/i, /glm-5/i, /flash-next/i, /nemotron.*super/i, /qwen4/i, /qwen3\.8-27b/i, /gemma-4/i];

const base = () => (process.env.GEEPER_MAGNITUDE_URL ?? `http://127.0.0.1:${process.env.MAGNITUDE_PORT ?? 10100}`).replace(/\/$/, "");

/** Dónde deja el CLI cada instalador (Linux y macOS en ~/.magnitude/bin; Windows en Programas). */
function binario(): string | null {
  const propio = process.env.GEEPER_MAGNITUDE_BIN;
  if (propio) return existsSync(propio) ? propio : null;
  if (process.env.VITEST) return null;
  const candidatos =
    process.platform === "win32"
      ? [
          path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local"), "Programs", "Magnitude CLI", "magnitude.exe"),
          path.join(os.homedir(), ".magnitude", "bin", "magnitude.exe"),
        ]
      : [path.join(os.homedir(), ".magnitude", "bin", "magnitude"), "/usr/bin/magnitude"];
  return candidatos.find((c) => existsSync(c)) ?? null;
}

function apagado(): boolean {
  if (process.env.GEEPER_MAGNITUDE === "0") return true;
  // En las pruebas nunca se habla con un Magnitude real (usaría la GPU): sólo con el que la prueba levanta.
  return Boolean(process.env.VITEST) && !process.env.GEEPER_MAGNITUDE_URL;
}

/** ¿Está instalado el CLI? (sin mirar si hay servicio). */
export function magnitudeInstalado(): boolean {
  return !apagado() && binario() !== null;
}

export async function magnitudeVivo(): Promise<boolean> {
  if (apagado()) return false;
  return fetch(`${base()}/health`, { signal: AbortSignal.timeout(1000) }).then((r) => r.ok, () => false);
}

async function listar(signal?: AbortSignal): Promise<string[]> {
  const r = await fetch(`${base()}/inference/v1/models`, { signal: signal ?? AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const d = (await r.json()) as { data?: { id?: string }[] };
  return (d.data ?? []).map((m) => m.id ?? "").filter(Boolean);
}

/** Ordena de más capaz a menos (pura). */
export function ordenarMagnitude(ids: string[]): string[] {
  const rango = (id: string) => {
    const i = PREFERIDOS.findIndex((p) => p.test(id));
    return i < 0 ? PREFERIDOS.length : i;
  };
  return [...ids].sort((a, b) => rango(a) - rango(b));
}

/** Qué modelo usar (pura): el pedido, el fijado con GEEPER_MAGNITUDE_MODELO o el más capaz. */
export function elegirModeloMagnitude(ids: string[], pedido?: string): string | null {
  const buscado = pedido && pedido !== "auto" ? pedido : process.env.GEEPER_MAGNITUDE_MODELO;
  if (buscado) return ids.find((i) => i === buscado) ?? ids.find((i) => i.toLowerCase().includes(buscado.toLowerCase())) ?? null;
  return ordenarMagnitude(ids)[0] ?? null;
}

/** Cuánto esperar, tras abrir el servicio, a que aparezcan los modelos que entran. */
const ESPERA_MODELOS_MS = 300_000;

let cache: { cuando: number; ids: string[] } | null = null;

/** Los modelos que ofrece el servicio abierto, de más capaz a menos; vacío si no hay servicio. */
export async function modelosMagnitude(): Promise<string[]> {
  if (cache && Date.now() - cache.cuando < 60_000) return cache.ids;
  const ids = (await magnitudeVivo()) ? ordenarMagnitude(await listar().catch(() => [])) : [];
  // Vacía no se guarda: recién abierto, Magnitude tarda en mostrar los modelos que entran.
  cache = ids.length ? { cuando: Date.now(), ids } : null;
  return ids;
}

/** «unsloth/Qwen3.8-Flash-Next-GGUF:UD-Q4_K_XL» o «local:qwen3.8-flash-next-q4_k_m:517a…» → «Qwen3.8 Flash Next». */
export function nombreMagnitude(id: string): string {
  const base = id.replace(/^local:/, "").replace(/^.*\//, "").replace(/[:@].*$/, "").replace(/-GGUF$/i, "").replace(/-(UD-)?I?Q\d.*$/i, "");
  return base
    .split("-")
    .map((p) => (/^a?\d+(\.\d+)?b$/i.test(p) ? p.toUpperCase() : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(" ");
}

/** El servicio se cierra con todo lo que abrió debajo (el motor de inferencia). */
async function cerrar(hijo: ChildProcess): Promise<void> {
  if (hijo.exitCode !== null || hijo.signalCode !== null || !hijo.pid) return;
  const salio = new Promise<void>((ok) => hijo.once("exit", () => ok()));
  const señalar = (fuerte: boolean) => {
    try {
      if (process.platform === "win32") spawn("taskkill", ["/pid", String(hijo.pid), "/t", ...(fuerte ? ["/f"] : [])], { windowsHide: true, stdio: "ignore" });
      else process.kill(-hijo.pid!, fuerte ? "SIGKILL" : "SIGINT");
    } catch {
      // ya salió
    }
  };
  señalar(false);
  // Magnitude tarda hasta ~1 min en cerrar con un modelo grande cargado: forzar antes deja su servicio suelto.
  const forzar = setTimeout(() => señalar(true), 120_000);
  await salio;
  clearTimeout(forzar);
}

export interface OpcionesMagnitude {
  timeout: number;
  signal?: AbortSignal;
  log?: (linea: string) => void;
  /** El modelo que eligió la persona (`auto` o parte de su id); sin él, sólo se usa en pedidos largos. */
  modelo?: string;
  /** false = respuesta en texto (conversar); por defecto se pide JSON. */
  json?: boolean;
}

/** ¿Este pedido sin modelo elegido va a Magnitude? (pura salvo el disco). */
export function usarMagnitude(prompt: string, timeout: number): boolean {
  return timeout >= TOPE_MINIMO_MS && prompt.length >= LARGO_PARA_MAGNITUDE && !apagado();
}

export async function preguntarMagnitude(prompt: string, op: OpcionesMagnitude): Promise<string | null> {
  const elegido = op.modelo !== undefined;
  if (!elegido && !usarMagnitude(prompt, op.timeout)) return null;
  if (apagado()) return null;
  const timeout = elegido ? Math.max(op.timeout, TOPE_ELEGIDO_MS) : op.timeout;
  const limite = AbortSignal.timeout(timeout);
  const signal = op.signal ? AbortSignal.any([op.signal, limite]) : limite;
  let hijo: ChildProcess | null = null;
  try {
    if (!(await magnitudeVivo())) {
      const bin = binario();
      if (!bin) return null;
      op.log?.("Abriendo Magnitude…");
      hijo = spawn(bin, ["serve"], { detached: process.platform !== "win32", stdio: "ignore", windowsHide: true });
      let salio = false;
      hijo.once("error", () => (salio = true));
      hijo.once("exit", () => (salio = true));
      for (let i = 0; ; i++) {
        if (salio) throw new Error("el servicio se cerró al abrir");
        if (i > 120) throw new Error("el servicio no abrió a tiempo");
        if (await magnitudeVivo()) break;
        if (signal.aborted) throw signal.reason;
        await new Promise((ok) => setTimeout(ok, 500));
      }
    }
    // La lista sólo trae los modelos que entran, y eso se sabe cuando Magnitude termina de medir la tarjeta:
    // recién abierto puede tardar un par de minutos en mostrarlos.
    const hasta = Date.now() + (hijo ? ESPERA_MODELOS_MS : 0);
    let modelo = elegirModeloMagnitude(ordenarMagnitude(await listar(signal)), op.modelo);
    while (!modelo && Date.now() < hasta) {
      if (signal.aborted) throw signal.reason;
      await new Promise((ok) => setTimeout(ok, 3000));
      modelo = elegirModeloMagnitude(ordenarMagnitude(await listar(signal)), op.modelo);
    }
    if (!modelo) throw new Error(op.modelo && op.modelo !== "auto" ? `no tiene «${op.modelo}»` : "no tiene modelos descargados");
    op.log?.(`Pidiendo a ${nombreMagnitude(modelo)} (Magnitude)…`);
    const r = await fetch(`${base()}/inference/v1/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: modelo,
        messages: [{ role: "user", content: prompt }],
        ...(op.json === false ? {} : { response_format: { type: "json_object" } }),
        reasoning_effort: "none",
        temperature: 0.6,
      }),
      signal,
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const d = (await r.json()) as { choices?: { message?: { content?: string } }[] };
    const texto = d.choices?.[0]?.message?.content ?? "";
    if (!texto.trim()) throw new Error("respuesta vacía");
    return texto;
  } catch (e) {
    if (op.signal?.aborted) throw op.signal.reason;
    op.log?.(`Magnitude: ${limite.aborted ? "no respondió a tiempo" : (e as Error).message}; sigo con lo de siempre.`);
    return null;
  } finally {
    if (hijo) await cerrar(hijo);
  }
}
