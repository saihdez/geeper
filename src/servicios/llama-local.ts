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
import { anotarUso, tokensDeChat } from "./uso-modelos";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { preguntarLmStudio } from "./lmstudio-local";
import { basaltInstalado, preguntarBasalt } from "./basalt-local";
import { PREFIJO_MAGNITUDE, preguntarMagnitude } from "./magnitude-local";
import { postLargo } from "@/lib/post-largo";
import { analisisComplejo, consultarHarness, harnessDisponible, revisarFormato } from "./deepseek-harness";
import { ESTUDIO } from "@/lib/rutas";
import { QWEN4_CODIGO } from "./shady/enrutador";

export const LLAMA_SERVER = process.env.GEEPER_LLAMA_SERVER ?? path.join(ESTUDIO, "src", "llama.cpp", "build", "bin", "llama-server");

// El LoRA de mrfakename corresponde a Flash 1214. Nunca se aplica al original de Magnitude.
export const ESPERA_DEEPSEEK = 45 * 60_000;
const FLASH = "DeepSeek-V4.1-Flash-1214";
const IA = path.join(os.homedir(), "ia-modelos");
export const DEEPSEEK_LIBRE = `gguf:${FLASH}-abliterated.gguf`;
const LORA = path.join(IA, "adaptadores", DEEPSEEK_LIBRE.slice(5));
const partesFlash = Array.from({ length: 6 }, (_, i) =>
  path.join(IA, "gguf", "unsloth", `${FLASH}-GGUF`, "UD-IQ2_XXS", `${FLASH}-UD-IQ2_XXS-0000${i + 1}-of-00006.gguf`));

export function deepseekLibreDisponible(): boolean {
  return existsSync(LLAMA_SERVER) && existsSync(LORA) && partesFlash.every((p) => existsSync(p));
}

/**
 * Qwen4 35B para programar: el mismo GGUF más un adaptador entrenado con tareas de Fable 5 (DECISIONES §126).
 * Es sólo el adaptador (100 MB): el modelo entero de su autor no abre sin la tabla n-gram, que aquí ya está.
 */
export const QWEN4_GGUF = path.join(ESTUDIO, "modelos", "gguf", "Qwen4-35B-A3B-UD-Q4_K_XL-00001-of-00002.gguf");
export { QWEN4_CODIGO };
const LORA_CODIGO = path.join(ESTUDIO, "modelos", "adaptadores", QWEN4_CODIGO.slice(5));

/** El adaptador de código, sólo para el GGUF del que salió. `GEEPER_ADAPTADOR_CODIGO=0` lo apaga. */
export function argsAdaptadorCodigo(gguf: string): string[] {
  return process.env.GEEPER_ADAPTADOR_CODIGO !== "0" && gguf === QWEN4_GGUF && existsSync(LORA_CODIGO) ? ["--lora", LORA_CODIGO] : [];
}

export const qwen4CodigoDisponible = () => existsSync(LLAMA_SERVER) && existsSync(QWEN4_GGUF) && argsAdaptadorCodigo(QWEN4_GGUF).length > 0;

/**
 * Qwen3.8-27B a ~3 bits (Unsloth UD-IQ3_S, 12 GB): cabe entero en 16 GB de VRAM y trae las cabezas MTP, así
 * que responde varias veces más rápido que un modelo repartido entre VRAM y RAM. Si no está, el GGUF de
 * Gemma 4 26B sacado del Ollama de MPT (`llama traer-de-ollama gemma4:26b`).
 */
const QWEN_MTP = path.join(ESTUDIO, "modelos", "gguf", "Qwen3.8-27B-UD-IQ3_S.gguf");
const GEMMA_26 = path.join(ESTUDIO, "modelos", "gguf", "gemma4-26b.gguf");

/**
 * El primero de los `preferidos` que esté; si no hay ninguno, el modelo más liviano de la carpeta: en una computadora
 * de 16 GB los de siempre no caben, y sin esto la IA local decía que faltaba Docker teniendo otro modelo bajado.
 */
export function modeloEnDisco(preferidos: readonly string[]): string {
  const hay = preferidos.find((p) => existsSync(p));
  if (hay) return hay;
  const dir = path.dirname(preferidos[0]!);
  const otros = (existsSync(dir) ? readdirSync(dir) : [])
    .filter((f) => f.endsWith(".gguf") && !/-borrador\.gguf$|mmproj|-\d{5}-of-\d{5}\.gguf$/i.test(f))
    .map((f) => ({ f: path.join(dir, f), bytes: statSync(path.join(dir, f), { throwIfNoEntry: false })?.size ?? 0 }))
    .filter((m) => m.bytes > 0)
    .sort((a, b) => a.bytes - b.bytes);
  return otros[0]?.f ?? preferidos.at(-1)!;
}
export const LLAMA_MODELO = process.env.GEEPER_LLAMA_MODELO ?? modeloEnDisco([QWEN_MTP, GEMMA_26]);
/**
 * Borrador de Gemma 4 (la capa «draft» del mismo modelo de Ollama): decodificación especulativa, misma
 * respuesta y más rápida. Si no está, se usa sin él. `GEEPER_LLAMA_BORRADOR=0` lo apaga.
 */
export const LLAMA_BORRADOR = process.env.GEEPER_LLAMA_BORRADOR_RUTA ?? LLAMA_MODELO.replace(/\.gguf$/, "-borrador.gguf");
/** 8080 es la API de MPT y 8501 su web. */
export const LLAMA_PUERTO = Number(process.env.GEEPER_LLAMA_PUERTO ?? 8095);
/** Cargar ~16 GB del disco y repartir capas entre VRAM y RAM. */
const ESPERA_CARGA_MS = 240_000;
/** Qwen4 pesa 25 GB y se lee del disco de Windows. */
const ESPERA_CARGA_QWEN4_MS = 8 * 60_000;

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

/**
 * Qwen4 35B no cabe en 16 GB: sus expertos de 24 capas van a la RAM (sólo ~3B se usan por palabra) y la tabla
 * n-gram se lee del disco cuando hace falta. Es la receta de `llama atajos qwen4`; `GEEPER_JUEGOS_CPU_MOE` la ajusta.
 */
export function argsMoe(gguf: string): string[] {
  if (!/qwen4/i.test(path.basename(gguf))) return [];
  return [
    "-ngl", "999", "--n-cpu-moe", process.env.GEEPER_JUEGOS_CPU_MOE ?? "24", "-ot", "per_layer_token_embd=CPU",
    "--load-mode", "mmap", "--lazy-mode", "on",
  ];
}

export function argsServidor(contexto: number, modelo = LLAMA_MODELO): string[] {
  const borrador = modelo === LLAMA_MODELO ? LLAMA_BORRADOR : modelo.replace(/\.gguf$/, "-borrador.gguf");
  return [
    ...(modelo === DEEPSEEK_LIBRE
      ? ["-m", partesFlash[0]!, "--lora", LORA, "--load-mode", "mmap", "--no-repack", "--no-warmup", "--no-host", "--cpu-moe", "--timeout", String(ESPERA_DEEPSEEK / 1000)]
      : modelo === QWEN4_CODIGO
        ? ["-m", QWEN4_GGUF, ...argsAdaptadorCodigo(QWEN4_GGUF), "-ctk", "q8_0", "-ctv", "q8_0", "--top-p", "0.8", "--top-k", "20", "--min-p", "0"]
        : ["-m", modelo]),
    "--host", "127.0.0.1", "--port", String(LLAMA_PUERTO),
    // --fit (por defecto) reparte las capas según la VRAM libre: el 26B no entra entero en 16 GB.
    "-fa", "on", "--jinja", "-c", String(contexto), "-np", "1",
    "--reasoning", "off", "--no-webui",
    // El tipo de especulación (Gemma 4: borrador que comparte la caché) lo deduce llama.cpp del GGUF.
    ...(process.env.GEEPER_LLAMA_BORRADOR !== "0" && existsSync(borrador) ? ["-md", borrador] : []),
    ...argsMtp(modelo),
    ...argsMoe(modelo),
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

/** Mantiene el mismo modelo cargado durante todos los pasos de una tarea. El llamador toma el candado. */
export async function abrirLlama(modelo: string, contexto: number, signal: AbortSignal) {
  signal.throwIfAborted();
  const base = `http://127.0.0.1:${LLAMA_PUERTO}`;
  const ocupado = await fetch(`${base}/health`, { signal: AbortSignal.timeout(1000) }).then(() => true, () => false);
  if (ocupado) throw new Error(`El puerto ${LLAMA_PUERTO} ya está en uso`);
  const hijo = spawn(LLAMA_SERVER, argsServidor(contexto, modelo), { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
  let stderr = "";
  hijo.stderr.on("data", (d: Buffer) => (stderr = (stderr + d.toString()).slice(-4000)));
  let fallo: Error | undefined;
  hijo.once("error", (e) => { fallo = e; });
  hijo.once("exit", (c, s) => { fallo = new Error(`llama-server salió con ${c ?? s}`); });
  try {
    const hasta = Date.now() + (/qwen4/i.test(modelo) ? ESPERA_CARGA_QWEN4_MS : ESPERA_CARGA_MS);
    for (;;) {
      signal.throwIfAborted();
      if (fallo) throw fallo;
      if (Date.now() > hasta) throw new Error("el modelo no terminó de cargar a tiempo");
      const ok = await fetch(`${base}/health`, { signal }).then((r) => r.ok, () => false);
      if (ok && !fallo) break;
      await dormir(500, signal);
    }
    return { url: `${base}/v1/chat/completions`, cerrar: () => cerrar(hijo) };
  } catch (e) {
    if (hijo.pid) await cerrar(hijo);
    if (signal.aborted) throw signal.reason;
    const cola = stderr.trim().split("\n").slice(-3).join(" | ").slice(0, 300);
    throw new Error(`${(e as Error).message}${cola ? ` (${cola})` : ""}`);
  }
}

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

async function pedirChat(url: string, prompt: string, op: OpcionesLlama, signal: AbortSignal): Promise<string> {
  const pedir = op.modelo === DEEPSEEK_LIBRE ? postLargo : fetch;
  const r = await pedir(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    // Muestreo recomendado para Gemma (el mismo que trae su Modelfile en Ollama).
    body: JSON.stringify({
      messages: [{ role: "user", content: prompt }],
      ...(op.json === false ? {} : { response_format: { type: "json_object" } }),
      temperature: 1.0, top_k: 64, top_p: 0.95,
    }),
    signal,
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const d = await r.json();
  anotarUso("pc", `gguf:${path.basename(op.modelo ?? LLAMA_MODELO)}`, { tokens: tokensDeChat(d) });
  return textoRespuesta(d);
}

/** Falló llama.cpp: si la persona canceló, se lanza la cancelación; si no, se avisa por qué y se sigue con Ollama. */
function seguirConOllama(e: unknown, op: OpcionesLlama, limite: AbortSignal): null {
  if (op.signal?.aborted) throw op.signal.reason;
  const motivo = limite.aborted ? "no respondió a tiempo" : (e as Error).message;
  op.log?.(`llama.cpp: ${motivo}; sigo con Ollama.`);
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
  if (op.modelo === DEEPSEEK_LIBRE ? !deepseekLibreDisponible() : !llamaDisponible()) return null;
  // Sin un modelo elegido a mano, los pedidos largos van primero a Qwen4 con basalt.
  if (!op.modelo) {
    const deBasalt = await preguntarBasalt(prompt, op);
    if (deBasalt !== null) return deBasalt;
  }
  const limite = AbortSignal.timeout(op.timeout);
  const signal = op.signal ? AbortSignal.any([op.signal, limite]) : limite;
  const contexto = Math.min(32_768, Math.max(8192, 2048 * Math.ceil((prompt.length / 2 + 4096) / 2048)));
  let motor: Awaited<ReturnType<typeof abrirLlama>> | undefined;
  try {
    op.log?.(`Cargando ${nombreMotorLlama(op.modelo)}…`);
    motor = await abrirLlama(op.modelo ?? LLAMA_MODELO, contexto, signal);
    const sesion = { puerto: LLAMA_PUERTO, contexto, signal, log: op.log };
    if (op.json === false && analisisComplejo(prompt)) {
      const analisis = await consultarHarness({ ...sesion, modo: "analisis", texto: prompt });
      if (analisis) return analisis;
    }
    const respuesta = await pedirChat(motor.url, prompt, op, signal);
    if (!op.erroresJson || !harnessDisponible()) return respuesta;
    return await revisarFormato(respuesta, op.erroresJson, texto =>
      consultarHarness({ ...sesion, modo: "reparar", texto }));
  } catch (e) {
    return seguirConOllama(e, op, limite);
  } finally {
    await motor?.cerrar();
  }
}
