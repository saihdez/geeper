/**
 * Motor de texto local con llama.cpp (títulos, ganchos, texto de publicación, traducción, efectos de
 * sonido). Para cada pedido se abre `llama-server` con el GGUF del estudio, se pide la respuesta en JSON
 * por la API compatible con OpenAI y se cierra: la VRAM queda libre antes de soltar el candado de GPU, que
 * siempre toma quien llama.
 *
 * Si no hay llama.cpp o su modelo (la app de escritorio, una PC sin compilar) o si falla, devuelve null y
 * quien llama sigue con el Ollama de MPT. `pedirJson` (llm-local.ts) lo usa primero, con su esquema. `GEEPER_LLM=ollama` lo apaga.
 *
 * Sin «pensar en voz alta» (`--reasoning off`): Gemma razonaba antes del JSON y rompía la lectura (ver
 * ganchos.ts). `response_format: json_object` fuerza JSON con gramática, así que la salida siempre se puede
 * leer.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { preguntarLmStudio } from "./lmstudio-local";
import { basaltInstalado, preguntarBasalt } from "./basalt-local";
import { PREFIJO_MAGNITUDE, preguntarMagnitude } from "./magnitude-local";
import { analisisComplejo, consultarHarness, harnessDisponible, revisarFormato } from "./deepseek-harness";
import { ESTUDIO } from "./rutas";

export const LLAMA_SERVER = process.env.GEEPER_LLAMA_SERVER ?? path.join(ESTUDIO, "src", "llama.cpp", "build", "bin", "llama-server");
/**
 * Qwen3.8-27B a ~3 bits (Unsloth UD-IQ3_S, 12 GB): cabe entero en 16 GB de VRAM y trae las cabezas MTP, así
 * que responde varias veces más rápido que un modelo repartido entre VRAM y RAM. Si no está, el GGUF de
 * Gemma 4 26B sacado del Ollama de MPT (`llama traer-de-ollama gemma4:26b`).
 */
const QWEN_MTP = path.join(ESTUDIO, "modelos", "gguf", "Qwen3.8-27B-UD-IQ3_S.gguf");
export const LLAMA_MODELO =
  process.env.GEEPER_LLAMA_MODELO ?? (existsSync(QWEN_MTP) ? QWEN_MTP : path.join(ESTUDIO, "modelos", "gguf", "gemma4-26b.gguf"));
/**
 * Borrador de Gemma 4 (la capa «draft» del mismo modelo de Ollama): decodificación especulativa, misma
 * respuesta y más rápida. Si no está, se usa sin él. `GEEPER_LLAMA_BORRADOR=0` lo apaga.
 */
export const LLAMA_BORRADOR = process.env.GEEPER_LLAMA_BORRADOR_RUTA ?? LLAMA_MODELO.replace(/\.gguf$/, "-borrador.gguf");
/** 8080 es la API de MPT y 8501 su web. */
export const LLAMA_PUERTO = Number(process.env.GEEPER_LLAMA_PUERTO ?? 8095);
/** Cargar ~16 GB del disco y repartir capas entre VRAM y RAM. */
const ESPERA_CARGA_MS = 240_000;

export interface OpcionesLlama {
  timeout: number;
  signal?: AbortSignal;
  log?: (linea: string) => void;
  /** Otro modelo distinto del de siempre (lo elige la persona): un GGUF, `lms:<clave>`, `basalt:qwen4` o `magnitude:<id>`. */
  modelo?: string;
  /** false = respuesta en texto (conversar); por defecto se pide JSON. */
  json?: boolean;
  /** Sólo se usa si falla el contrato de la respuesta estructurada. */
  erroresJson?: (respuesta: string) => string | null;
}

/** ¿Se puede usar llama.cpp? Se lee en cada llamada: las pruebas fijan las variables antes. */
export function llamaDisponible(): boolean {
  if (process.env.GEEPER_LLM === "ollama") return false;
  // En las pruebas nunca se abre el llama-server real (usaría la GPU): sólo si la prueba lo pide.
  if (process.env.VITEST && process.env.GEEPER_LLM !== "llama") return false;
  return existsSync(LLAMA_SERVER) && existsSync(LLAMA_MODELO);
}

/** Qwen4: el motor que más conviene es basalt, con LM Studio de respaldo. */
export const MODELO_BASALT = "basalt:qwen4";
const QWEN4_LMS = "qwen4-35b-a3b";

/** Nombre corto del motor para registros e informes. */
export function nombreMotorLlama(modelo = LLAMA_MODELO): string {
  if (modelo === MODELO_BASALT) return "basalt (Qwen4)";
  if (modelo.startsWith("lms:")) return `LM Studio (${modelo.slice(4)})`;
  return `llama.cpp (${path.basename(modelo, ".gguf")})`;
}

/**
 * Decodificación especulativa con las cabezas MTP que el propio GGUF trae (Qwen3.5 en adelante, o un archivo
 * con «mtp» en el nombre): ~+50 % de velocidad con la misma respuesta. `GEEPER_LLAMA_MTP=0` la apaga.
 */
export function argsMtp(modelo: string): string[] {
  if (process.env.GEEPER_LLAMA_MTP === "0") return [];
  return /qwen3\.[5-9]|qwen4|mtp/i.test(path.basename(modelo)) ? ["--spec-type", "draft-mtp", "--spec-draft-n-max", "2"] : [];
}

export function argsServidor(contexto: number, modelo = LLAMA_MODELO): string[] {
  const borrador = modelo === LLAMA_MODELO ? LLAMA_BORRADOR : modelo.replace(/\.gguf$/, "-borrador.gguf");
  return [
    "-m", modelo,
    "--host", "127.0.0.1", "--port", String(LLAMA_PUERTO),
    // --fit (por defecto) reparte las capas según la VRAM libre: el 26B no entra entero en 16 GB.
    "-fa", "on", "--jinja", "-c", String(contexto), "-np", "1",
    "--reasoning", "off", "--no-webui",
    // El tipo de especulación (Gemma 4: borrador que comparte la caché) lo deduce llama.cpp del GGUF.
    ...(process.env.GEEPER_LLAMA_BORRADOR !== "0" && existsSync(borrador) ? ["-md", borrador] : []),
    ...argsMtp(modelo),
  ];
}

/** Cierra el servidor y espera a que salga (si no, la VRAM sigue ocupada al soltar el candado). */
async function cerrar(hijo: ChildProcess): Promise<void> {
  if (hijo.exitCode !== null || hijo.signalCode !== null) return;
  const salio = new Promise<void>((ok) => hijo.once("exit", () => ok()));
  hijo.kill("SIGTERM");
  const forzar = setTimeout(() => hijo.kill("SIGKILL"), 10_000);
  await salio;
  clearTimeout(forzar);
}

const dormir = (ms: number, signal: AbortSignal) =>
  new Promise<void>((ok, mal) => {
    const t = setTimeout(ok, ms);
    signal.addEventListener("abort", () => (clearTimeout(t), mal(signal.reason)), { once: true });
  });

function textoRespuesta(d: { choices?: { message?: { content?: string } }[] }) {
  const texto = d.choices?.[0]?.message?.content ?? "";
  if (!texto.trim()) throw new Error("respuesta vacía");
  return texto;
}

/**
 * Los otros motores locales según el modelo pedido: basalt, LM Studio o Magnitude. `listo` si ya respondió
 * uno (o es el único que vale); si no, con qué opciones seguir con llama.cpp.
 */
async function porOtroMotor(prompt: string, op: OpcionesLlama): Promise<{ listo: string | null } | { op: OpcionesLlama }> {
  if (op.modelo === MODELO_BASALT) return { listo: (await preguntarBasalt(prompt, { ...op, elegido: true })) ?? await preguntarLmStudio(QWEN4_LMS, prompt, op) };
  if (op.modelo?.startsWith("lms:")) return { listo: await preguntarLmStudio(op.modelo.slice(4), prompt, op) };
  if (op.modelo?.startsWith(PREFIJO_MAGNITUDE)) {
    const deMagnitude = await preguntarMagnitude(prompt, { ...op, modelo: op.modelo.slice(PREFIJO_MAGNITUDE.length) });
    if (deMagnitude !== null) return { listo: deMagnitude };
    op = { ...op, modelo: undefined };
  }
  // Sin basalt (la app de escritorio, otra PC), los pedidos largos van al Magnitude de la persona si lo tiene.
  if (!op.modelo && !basaltInstalado()) {
    const deMagnitude = await preguntarMagnitude(prompt, { ...op, modelo: undefined });
    if (deMagnitude !== null) return { listo: deMagnitude };
  }
  return { op };
}

interface ServidorLlama { hijo: ChildProcess; stderr: string; terminado: string | null }

/** Arranca llama-server; null (con su aviso) si el puerto ya está en uso o no arrancó. */
async function arrancarLlama(contexto: number, op: OpcionesLlama): Promise<ServidorLlama | null> {
  // Otro servidor en el puerto (p. ej. un `llama servidor` abierto a mano): no se le pregunta a ése.
  const ocupado = await fetch(`http://127.0.0.1:${LLAMA_PUERTO}/health`, { signal: AbortSignal.timeout(1000) }).then(() => true, () => false);
  if (ocupado) {
    op.log?.(`El puerto ${LLAMA_PUERTO} ya está en uso; sigo con Ollama.`);
    return null;
  }
  let hijo: ChildProcess;
  try {
    hijo = spawn(LLAMA_SERVER, argsServidor(contexto, op.modelo), { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
  } catch (e) {
    op.log?.(`llama.cpp no arrancó (${(e as Error).message}); sigo con Ollama.`);
    return null;
  }
  const servidor: ServidorLlama = { hijo, stderr: "", terminado: null };
  hijo.stderr?.on("data", (d: Buffer) => (servidor.stderr = (servidor.stderr + d.toString()).slice(-4000)));
  const murio = new Promise<string>((ok) => {
    hijo.once("error", (e) => ok(e.message));
    hijo.once("exit", (c, s) => ok(`salió con ${c ?? s}`));
  });
  void murio.then((m) => (servidor.terminado = m));
  return servidor;
}

/** Espera a que el modelo termine de cargar (o a que el servidor muera, se acabe el tiempo o se cancele). */
async function esperarServidor(servidor: ServidorLlama, base: string, signal: AbortSignal) {
  const hasta = Date.now() + ESPERA_CARGA_MS;
  for (;;) {
    if (servidor.terminado) throw new Error(`llama-server ${servidor.terminado}`);
    if (Date.now() > hasta) throw new Error("el modelo no terminó de cargar a tiempo");
    const ok = await fetch(`${base}/health`, { signal }).then((r) => r.ok, () => false);
    if (signal.aborted) throw signal.reason;
    if (ok) break;
    await dormir(500, signal);
  }
}

async function pedirChat(base: string, prompt: string, json: boolean, signal: AbortSignal): Promise<string> {
  const r = await fetch(`${base}/v1/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    // Muestreo recomendado para Gemma (el mismo que trae su Modelfile en Ollama).
    body: JSON.stringify({
      messages: [{ role: "user", content: prompt }],
      ...(json ? { response_format: { type: "json_object" } } : {}),
      temperature: 1.0, top_k: 64, top_p: 0.95,
    }),
    signal,
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return textoRespuesta(await r.json());
}

/** Falló llama.cpp: si la persona canceló, se lanza la cancelación; si no, se avisa por qué y se sigue con Ollama. */
function seguirConOllama(e: unknown, op: OpcionesLlama, limite: AbortSignal, stderr: string): null {
  if (op.signal?.aborted) throw op.signal.reason;
  const cola = stderr.trim().split("\n").slice(-3).join(" | ");
  const motivo = limite.aborted ? "no respondió a tiempo" : (e as Error).message;
  op.log?.(`llama.cpp: ${motivo}${cola ? ` (${cola.slice(0, 300)})` : ""}; sigo con Ollama.`);
  return null;
}

/**
 * Pregunta a llama.cpp y devuelve el texto (JSON). null si no está disponible o falló: quien llama usa
 * Ollama. Si la persona canceló (`signal`), lanza el error de cancelación en vez de seguir con Ollama.
 */
export async function preguntarLlama(prompt: string, opciones: OpcionesLlama): Promise<string | null> {
  const previo = await porOtroMotor(prompt, opciones);
  if ("listo" in previo) return previo.listo;
  const op = previo.op;
  if (!llamaDisponible()) return null;
  // Sin un modelo elegido a mano, los pedidos largos van primero a Qwen4 con basalt.
  if (!op.modelo) {
    const deBasalt = await preguntarBasalt(prompt, op);
    if (deBasalt !== null) return deBasalt;
  }
  const limite = AbortSignal.timeout(op.timeout);
  const signal = op.signal ? AbortSignal.any([op.signal, limite]) : limite;
  const contexto = Math.min(32_768, Math.max(8192, 2048 * Math.ceil((prompt.length / 2 + 4096) / 2048)));
  const servidor = await arrancarLlama(contexto, op);
  if (!servidor) return null;
  const base = `http://127.0.0.1:${LLAMA_PUERTO}`;
  try {
    op.log?.(`Cargando ${nombreMotorLlama(op.modelo)}…`);
    await esperarServidor(servidor, base, signal);
    const sesion = { puerto: LLAMA_PUERTO, contexto, signal, log: op.log };
    if (op.json === false && analisisComplejo(prompt)) {
      const analisis = await consultarHarness({ ...sesion, modo: "analisis", texto: prompt });
      if (analisis) return analisis;
    }
    const respuesta = await pedirChat(base, prompt, op.json !== false, signal);
    if (!op.erroresJson || !harnessDisponible()) return respuesta;
    return await revisarFormato(respuesta, op.erroresJson, texto =>
      consultarHarness({ ...sesion, modo: "reparar", texto }));
  } catch (e) {
    return seguirConOllama(e, op, limite, servidor.stderr);
  } finally {
    await cerrar(servidor.hijo);
  }
}
