/**
 * Envía el resumen de campañas a la consola Dimerso: `PUT {GEEPER_CONSOLA_URL}{RUTA_CAMPANAS}`, firmado
 * con console-sig-v1 (firma.ts). Ver docs/ANUNCIOS.md «Consola Dimerso».
 *
 * - Sin las cuatro variables (o con un secreto corto) la consola no está configurada y no se hace nada.
 * - Un envío a la vez, con tiempo límite corto y sin seguir redirecciones. Si falla, no se reintenta
 *   solo: el siguiente guardado (o el botón) lo vuelve a intentar con el resumen al día.
 * - 409 `version_conflict` no es un error: la consola ya tenía un resumen más nuevo.
 * - El resultado del último envío queda en `consola-dimerso.json`, en la carpeta de datos.
 */
import { randomBytes } from "node:crypto";
import fsSync from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { parseEnv } from "node:util";
import { dirDatos } from "../rutas";
import { ACTOR_GEEPER, MOTIVO_SINCRONIZACION, RUTA_CAMPANAS, type ResumenCampanas } from "./campanas";
import { firmarPedido, secretoUsable, type Secreto } from "./firma";

export interface ConfigConsola {
  /** URL completa del endpoint (base + RUTA_CAMPANAS). */
  url: URL;
  /** La URL de la consola sin barra final (para armar otras rutas, como las de content/v1). */
  base: string;
  audiencia: string;
  secreto: Secreto;
}

export interface EstadoEnvio {
  /** ISO 8601 del intento. */
  cuando: string;
  ok: boolean;
  /** Frase corta para la persona; vacía si salió bien. */
  mensaje: string;
}

const TIEMPO_LIMITE_MS = 5000;
const ESPERA_MS = 1500;
const PATRON_AUDIENCIA = /^[a-z][a-z0-9-]{0,31}:[a-z][a-z0-9-]{0,31}$/;
const PATRON_LLAVE = /^[A-Za-z0-9_-]{1,32}$/;

type Entorno = Record<string, string | undefined>;

/** La configuración de la consola, o null si falta algo o algo no es válido (entonces no se envía). */
export function configuracionConsola(env: Entorno = process.env): ConfigConsola | null {
  const base = env.GEEPER_CONSOLA_URL?.trim();
  const audiencia = env.GEEPER_CONSOLA_AUDIENCIA?.trim();
  const llave = env.GEEPER_CONSOLA_LLAVE?.trim() || "k1";
  const valor = env.GEEPER_CONSOLA_SECRETO;
  if (!base || !audiencia || !secretoUsable(valor)) return null;
  if (!PATRON_AUDIENCIA.test(audiencia) || !PATRON_LLAVE.test(llave)) return null;
  const sinBarra = base.replace(/\/+$/, "");
  let url: URL;
  try {
    url = new URL(`${sinBarra}${RUTA_CAMPANAS}`);
  } catch {
    return null;
  }
  if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password || url.search || url.hash) return null;
  return { url, base: sinBarra, audiencia, secreto: { id: llave, valor } };
}

/**
 * El worker no carga `.env.local` (eso lo hace Next en la web). Para que también avise a la consola
 * cuando una publicación termina, toma de `.env.local` y `.env` sólo las `GEEPER_CONSOLA_*` que no
 * estén ya en el entorno. Nada más del archivo pasa al proceso. Devuelve los nombres que cargó.
 */
export function cargarConfigDeArchivos(dir = process.cwd(), env: Entorno = process.env): string[] {
  const cargadas: string[] = [];
  for (const nombre of [".env.local", ".env"]) {
    let texto: string;
    try {
      texto = fsSync.readFileSync(path.join(dir, nombre), "utf8");
    } catch {
      continue;
    }
    for (const [k, v] of Object.entries(parseEnv(texto))) {
      if (!k.startsWith("GEEPER_CONSOLA_") || env[k] !== undefined) continue;
      env[k] = v;
      cargadas.push(k);
    }
  }
  return cargadas;
}

export function rutaEstado(): string {
  return path.join(dirDatos(), "consola-dimerso.json");
}

export async function leerEstado(): Promise<EstadoEnvio | null> {
  try {
    const e = JSON.parse(await fs.readFile(rutaEstado(), "utf8")) as Partial<EstadoEnvio>;
    if (typeof e.cuando !== "string" || typeof e.ok !== "boolean") return null;
    return { cuando: e.cuando, ok: e.ok, mensaje: typeof e.mensaje === "string" ? e.mensaje : "" };
  } catch {
    return null;
  }
}

async function guardarEstado(e: EstadoEnvio): Promise<void> {
  const destino = rutaEstado();
  await fs.mkdir(path.dirname(destino), { recursive: true });
  const tmp = `${destino}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(e));
  await fs.rename(tmp, destino);
}

/** Lo que significa la respuesta, en palabras simples. */
async function interpretar(r: Response): Promise<{ ok: boolean; mensaje: string }> {
  if (r.status === 204 || r.status === 200) return { ok: true, mensaje: "" };
  const texto = await r.text().catch(() => "");
  if (r.status === 409 && texto.includes("version_conflict")) return { ok: true, mensaje: "La consola ya tenía un resumen más nuevo." };
  if (r.status === 401 && texto.includes("timestamp_out_of_window")) return { ok: false, mensaje: "La hora de esta computadora no coincide con la de la consola." };
  if (r.status === 401 || r.status === 403) return { ok: false, mensaje: "La consola no reconoció a Geeper: revisen la clave compartida." };
  if (r.status === 413) return { ok: false, mensaje: "Hay demasiadas campañas para enviarlas de una vez." };
  if (r.status === 400 || r.status === 422) return { ok: false, mensaje: "La consola no entendió el resumen: quizá espera otra versión de Geeper." };
  if (r.status === 404) return { ok: false, mensaje: "La consola todavía no sabe recibir campañas." };
  return { ok: false, mensaje: `La consola respondió con un error (${r.status}).` };
}

function mensajeDeFallo(e: unknown): string {
  const nombre = e instanceof Error ? e.name : "";
  if (nombre === "TimeoutError" || nombre === "AbortError") return "La consola no respondió a tiempo.";
  return "No hubo conexión con la consola.";
}

/**
 * Envía un resumen ya armado. Devuelve null (y no guarda nada) si la consola no está configurada.
 * Nunca lanza: un fallo queda en el estado y en el registro.
 */
export async function enviarResumen(resumen: ResumenCampanas, opciones: { env?: Entorno; tiempoLimiteMs?: number } = {}): Promise<EstadoEnvio | null> {
  const cfg = configuracionConsola(opciones.env);
  if (!cfg) return null;
  const cuando = new Date().toISOString();
  let resultado: { ok: boolean; mensaje: string };
  try {
    const cuerpo = JSON.stringify(resumen);
    const firma = firmarPedido({
      metodo: "PUT",
      audiencia: cfg.audiencia,
      ruta: cfg.url.pathname,
      cuerpo,
      actor: ACTOR_GEEPER,
      motivo: MOTIVO_SINCRONIZACION,
      idempotencia: randomBytes(18).toString("base64url"),
      secreto: cfg.secreto,
    });
    const r = await fetch(cfg.url, {
      method: "PUT",
      headers: { ...firma, "content-type": "application/json" },
      body: cuerpo,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(opciones.tiempoLimiteMs ?? TIEMPO_LIMITE_MS),
    });
    resultado = await interpretar(r);
    if (!resultado.ok) console.warn(`[consola] la consola respondió ${r.status} al resumen de campañas`);
  } catch (e) {
    resultado = { ok: false, mensaje: mensajeDeFallo(e) };
    console.warn(`[consola] no se pudo enviar el resumen de campañas: ${e instanceof Error ? e.message : String(e)}`);
  }
  const estado: EstadoEnvio = { cuando, ...resultado };
  await guardarEstado(estado).catch((e) => console.warn(`[consola] no se pudo guardar el estado del envío: ${e instanceof Error ? e.message : String(e)}`));
  return estado;
}

// Un envío a la vez y un solo temporizador por proceso (globalThis: sobrevive a la recarga en desarrollo).
const g = globalThis as typeof globalThis & { __geeperConsola?: { temporizador: ReturnType<typeof setTimeout> | null; cola: Promise<unknown> } };
const estadoProceso = (g.__geeperConsola ??= { temporizador: null, cola: Promise.resolve() });

/** Arma el resumen con lo que hay en la base y lo envía, detrás del envío anterior si hay uno en curso. */
export function enviarAhora(env?: Entorno): Promise<EstadoEnvio | null> {
  if (estadoProceso.temporizador) {
    clearTimeout(estadoProceso.temporizador);
    estadoProceso.temporizador = null;
  }
  const tarea = estadoProceso.cola.then(async () => {
    if (!configuracionConsola(env)) return null;
    const { resumenDesdeLaBase } = await import("./resumen");
    let resumen: ResumenCampanas;
    try {
      resumen = await resumenDesdeLaBase();
    } catch (e) {
      console.warn(`[consola] no se pudo armar el resumen de campañas: ${e instanceof Error ? e.message : String(e)}`);
      const estado: EstadoEnvio = { cuando: new Date().toISOString(), ok: false, mensaje: "No se pudo preparar el resumen de las campañas." };
      await guardarEstado(estado).catch(() => undefined);
      return estado;
    }
    return enviarResumen(resumen, { env });
  });
  estadoProceso.cola = tarea.catch(() => undefined);
  return tarea;
}

/**
 * Después de guardar una campaña: envía en un momento, sin bloquear ni romper el guardado. Varios
 * guardados seguidos (el editor guarda mientras se escribe) terminan en un solo envío.
 */
export function avisarCambioDeCampanas(esperaMs = ESPERA_MS): void {
  if (!configuracionConsola()) return;
  if (estadoProceso.temporizador) clearTimeout(estadoProceso.temporizador);
  estadoProceso.temporizador = setTimeout(() => {
    estadoProceso.temporizador = null;
    enviarAhora().catch((e) => console.warn(`[consola] envío fallido: ${e instanceof Error ? e.message : String(e)}`));
  }, esperaMs);
  estadoProceso.temporizador.unref?.();
}
