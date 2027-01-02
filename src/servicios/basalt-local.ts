import { conHarness } from "./deepseek-harness";
/**
 * Qwen4-35B-A3B con basalt para los pedidos de texto largos: mejor respuesta, 64k de contexto y mucho más
 * rápido generando, pero carga en ~50 s. Por eso los pedidos cortos siguen con llama.cpp (llama-local.ts),
 * que arranca antes. Como llama-server: se abre, se pide y se cierra, con el candado de GPU ya tomado por
 * quien llama. null = no se usó o falló: se sigue con llama.cpp.
 *
 * `GEEPER_BASALT=0` lo apaga; `GEEPER_BASALT=siempre` lo usa también en los pedidos cortos.
 */
import { anotarUso, tokensDeChat } from "./uso-modelos";
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { ESTUDIO } from "@/lib/rutas";

const MOTOR = () => process.env.GEEPER_BASALT_BIN ?? path.join(os.homedir(), "dev", "externos", "basalt", "bin", "basalt");
const CONFIG = () => process.env.GEEPER_BASALT_CONFIG ?? path.join(ESTUDIO, "basalt", "basalt_config.json");
const PUERTO = () => Number(process.env.GEEPER_BASALT_PUERTO ?? 8100);
/** Desde cuántos caracteres de pedido compensa esperar la carga. */
export const LARGO_PARA_BASALT = 6000;
/** Cargar el modelo más una respuesta no entra en menos que esto. */
const TOPE_MINIMO_MS = 120_000;

export interface OpcionesBasalt {
  timeout: number;
  signal?: AbortSignal;
  log?: (linea: string) => void;
  /** La persona eligió este modelo: va a basalt aunque el pedido sea corto. */
  elegido?: boolean;
  /** false = respuesta en texto (conversar); por defecto se pide JSON. */
  json?: boolean;
  erroresJson?: (texto: string) => string | null;
}

/** ¿Está instalado el motor? */
export function basaltInstalado(): boolean {
  if (process.env.GEEPER_BASALT === "0") return false;
  // En las pruebas nunca se abre el motor real (usaría la GPU).
  if (process.env.VITEST && !process.env.GEEPER_BASALT_BIN) return false;
  return existsSync(MOTOR()) && existsSync(CONFIG());
}

/** ¿Este pedido va a basalt? (sin mirar la memoria libre). */
export function usarBasalt(prompt: string, timeout: number): boolean {
  if (timeout < TOPE_MINIMO_MS) return false;
  if (process.env.GEEPER_BASALT !== "siempre" && prompt.length < LARGO_PARA_BASALT) return false;
  return basaltInstalado();
}

/** Qwen4 pide ~23 GB de RAM y casi toda la tarjeta: si no hay, ni se intenta. */
async function faltaMemoria(): Promise<string | null> {
  const ramMin = Number(process.env.GEEPER_BASALT_RAM_GB ?? 24);
  if (ramMin > 0) {
    const kb = Number(/MemAvailable:\s+(\d+)/.exec(readFileSync("/proc/meminfo", "utf8"))?.[1] ?? 0);
    if (kb / 1_048_576 < ramMin) return "no hay memoria RAM libre suficiente";
  }
  const vramMin = Number(process.env.GEEPER_BASALT_VRAM_MIB ?? 13_000);
  if (vramMin > 0) {
    const libre = await new Promise<number>((ok) =>
      execFile("nvidia-smi", ["--query-gpu=memory.free", "--format=csv,noheader,nounits"], { timeout: 10_000, windowsHide: true }, (e, salida) => ok(e ? 0 : Number(salida.trim()))),
    );
    if (libre < vramMin) return "la memoria de la tarjeta de video está ocupada";
  }
  return null;
}

/** La señal va a todo el grupo: el motor es un servidor de Python con el ejecutable debajo. */
async function cerrar(hijo: ChildProcess): Promise<void> {
  if (hijo.exitCode !== null || hijo.signalCode !== null || !hijo.pid) return;
  const salio = new Promise<void>((ok) => hijo.once("exit", () => ok()));
  const señalar = (s: NodeJS.Signals) => {
    try {
      process.kill(-hijo.pid!, s);
    } catch {
      // ya salió
    }
  };
  señalar("SIGINT");
  const forzar = setTimeout(() => señalar("SIGKILL"), 30_000);
  await salio;
  clearTimeout(forzar);
}

export interface MotorAbierto {
  /** Dirección de chat/completions, compatible con OpenAI. */
  url: string;
  modelo: string;
  cerrar(): Promise<void>;
}

/** Abre el motor y espera a que el modelo esté cargado, con el candado de GPU ya tomado. Lanza si no se puede. */
export async function abrirBasalt(signal: AbortSignal, log?: (linea: string) => void): Promise<MotorAbierto> {
  const base = `http://127.0.0.1:${PUERTO()}`;
  if (await fetch(`${base}/v1/status`, { signal: AbortSignal.timeout(1000) }).then(() => true, () => false)) throw new Error("otro programa lo está usando");
  const falta = await faltaMemoria();
  if (falta) throw new Error(falta);
  const python = path.join(ESTUDIO, "venvs", "basalt", "bin", "python");
  const librerias = [path.join(ESTUDIO, "cuda", "13.0", "lib64"), "/usr/lib/wsl/lib", process.env.LD_LIBRARY_PATH].filter(Boolean).join(":");
  log?.("Cargando Qwen4 (basalt)…");
  const hijo = spawn(MOTOR(), ["serve", "--config", CONFIG(), "--python", python], {
    detached: true,
    stdio: "ignore",
    windowsHide: true,
    env: { ...process.env, LD_LIBRARY_PATH: librerias },
  });
  let terminado = false;
  hijo.once("error", () => (terminado = true));
  hijo.once("exit", () => (terminado = true));
  try {
    for (;;) {
      if (terminado) throw new Error("el motor se cerró al cargar");
      const listo = await fetch(`${base}/v1/status`, { signal })
        .then(async (r) => ((await r.json()) as { loaded?: boolean }).loaded === true, () => false);
      if (signal.aborted) throw signal.reason;
      if (listo) break;
      await new Promise((ok) => setTimeout(ok, 500));
    }
  } catch (e) {
    await cerrar(hijo);
    throw e;
  }
  return { url: `${base}/v1/chat/completions`, modelo: "qwen4", cerrar: () => cerrar(hijo) };
}

export async function preguntarBasalt(prompt: string, op: OpcionesBasalt): Promise<string | null> {
  const timeout = op.elegido ? Math.max(op.timeout, TOPE_MINIMO_MS) : op.timeout;
  if (op.elegido ? !basaltInstalado() : !usarBasalt(prompt, timeout)) return null;
  const limite = AbortSignal.timeout(timeout);
  const signal = op.signal ? AbortSignal.any([op.signal, limite]) : limite;
  let motor: MotorAbierto | null = null;
  try {
    motor = await abrirBasalt(signal, op.log);
    const activo = motor;
    return await conHarness(prompt, op, signal, 64000, async (entrada, signal) => {
      const r = await fetch(activo.url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: activo.modelo,
          messages: [{ role: "user", content: entrada }],
          ...(op.json === false ? {} : { response_format: { type: "json_object" } }),
          reasoning_effort: "none",
          // Con 1.0 el JSON forzado a veces sale sin espacios (medido 2026-12-09).
          temperature: 0.6,
        }),
        signal,
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const d = (await r.json()) as { choices?: { message?: { content?: string } }[] };
      const texto = d.choices?.[0]?.message?.content ?? "";
      anotarUso("pc", "basalt:qwen4", { tokens: tokensDeChat(d) });
      if (!texto.trim()) throw new Error("respuesta vacía");
      return texto;
    });
  } catch (e) {
    if (op.signal?.aborted) throw op.signal.reason;
    op.log?.(`basalt: ${limite.aborted ? "no respondió a tiempo" : (e as Error).message}; sigo con llama.cpp.`);
    return null;
  } finally {
    await motor?.cerrar();
  }
}
