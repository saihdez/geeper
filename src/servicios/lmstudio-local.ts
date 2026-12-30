import { conHarness } from "./deepseek-harness";
/**
 * Los modelos de LM Studio (Windows) elegidos a mano para escribir, incluidos los sin censura. WSL no alcanza
 * el localhost de Windows, así que se habla con él por curl.exe y lms.exe. Como con llama-server: se carga, se
 * pide y se descarga, con el candado de GPU ya tomado por quien llama. null = no se pudo: quien llama sigue
 * con Ollama. `GEEPER_LMS=0` lo apaga.
 */
import { anotarUso, tokensDeChat } from "./uso-modelos";
import { execFile } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

const PUERTO = () => Number(process.env.GEEPER_LMS_PUERTO ?? 1234);
const CURL = () => process.env.GEEPER_LMS_CURL ?? "/mnt/c/Windows/System32/curl.exe";
/** Cargar 36 GB del disco no entra en menos que esto. */
const TOPE_MINIMO_MS = 300_000;
/** Qué parte del modelo va en la tarjeta cuando entero no cupo: el de 36 GB así usa unos 10 de los 16 y deja lugar a Windows. */
const PARTE_EN_TARJETA = "0.25";
/** Así dice LM Studio que el modelo se cayó (casi siempre, sin memoria en la tarjeta). */
const SE_CAYO = /channel error|crash|terminated|out of memory|insufficient|memoria/i;
/** Lo que queda en el registro cuando ni con menos en la tarjeta alcanzó. */
export const SIN_MEMORIA_LMS = "sin memoria en la tarjeta";

/** La ruta de lms.exe; null si no está (otra PC, apagado o en las pruebas). */
export function rutaLms(): string | null {
  const fijada = process.env.GEEPER_LMS;
  if (fijada === "0") return null;
  if (fijada) return existsSync(fijada) ? fijada : null;
  // En las pruebas nunca se abre el LM Studio real (usaría la GPU).
  if (process.env.VITEST || !existsSync("/mnt/c/Users")) return null;
  try {
    return (
      readdirSync("/mnt/c/Users")
        .map((u) => path.join("/mnt/c/Users", u, ".lmstudio", "bin", "lms.exe"))
        .find((r) => existsSync(r)) ?? null
    );
  } catch {
    // Windows a veces no deja leer su disco (sin memoria): sin LM Studio, los demás modelos siguen en la lista.
    return null;
  }
}

function correr(cmd: string, args: string[], op: { timeout: number; signal?: AbortSignal; entrada?: string }): Promise<string> {
  return new Promise((ok, mal) => {
    // Los .exe de Windows se lanzan desde una carpeta de Windows (desde la de Linux avisan por stderr).
    const cwd = existsSync("/mnt/c") ? "/mnt/c" : undefined;
    const hijo = execFile(cmd, args, { cwd, timeout: op.timeout, signal: op.signal, maxBuffer: 16 * 1024 * 1024, windowsHide: true }, (e, salida, err) =>
      e ? mal(new Error((err || salida || e.message).trim().slice(0, 300))) : ok(salida),
    );
    hijo.stdin?.on("error", () => {});
    hijo.stdin?.end(op.entrada ?? "");
  });
}

export interface ModeloLms {
  clave: string;
  /** Nombre del archivo, para no repetir un modelo que llama.cpp ya ofrece. */
  archivo: string;
  /** Entiende imágenes. */
  ve?: boolean;
}

let lista: { hasta: number; modelos: ModeloLms[] } | null = null;

export async function modelosLmStudio(): Promise<ModeloLms[]> {
  const lms = rutaLms();
  if (!lms) return [];
  // Cada selector de la pantalla la pide: se guarda un minuto.
  if (lista && lista.hasta > Date.now()) return lista.modelos;
  try {
    const todos = JSON.parse(await correr(lms, ["ls", "--json"], { timeout: 15_000 })) as { type?: string; modelKey?: string; path?: string; vision?: boolean }[];
    const modelos = todos
      .filter((m) => m.type === "llm" && m.modelKey)
      .map((m) => ({ clave: m.modelKey!, archivo: path.posix.basename(m.path ?? ""), ve: m.vision === true }));
    lista = { hasta: Date.now() + 60_000, modelos };
    return modelos;
  } catch {
    return [];
  }
}

export interface OpcionesLms {
  timeout: number;
  signal?: AbortSignal;
  log?: (linea: string) => void;
  /** false = respuesta en texto (conversar); por defecto se pide JSON. */
  json?: boolean;
  erroresJson?: (texto: string) => string | null;
}

export interface LmsAbierto {
  /** Manda un pedido a chat/completions y devuelve el estado HTTP y la respuesta tal cual. */
  pedir(cuerpo: unknown, signal: AbortSignal, timeoutMs: number): Promise<{ estado: number; texto: string }>;
  cerrar(): Promise<void>;
}

/** Carga un modelo de LM Studio y lo deja listo, con el candado de GPU ya tomado. Lanza si no se puede. */
export async function abrirLmStudio(clave: string, contexto: number, signal: AbortSignal, log?: (linea: string) => void): Promise<LmsAbierto> {
  const lms = rutaLms();
  if (!lms) throw new Error("LM Studio no está en esta computadora");
  const base = `http://127.0.0.1:${PUERTO()}`;
  const descargar = async () => void (await correr(lms, ["unload", "--all"], { timeout: 60_000 }).catch(() => ""));
  await correr(CURL(), ["-sS", "-f", "--max-time", "5", `${base}/v1/models`], { timeout: 10_000, signal }).catch(() =>
    correr(lms, ["server", "start"], { timeout: 60_000, signal }),
  );
  log?.(`Cargando ${clave} (LM Studio)…`);
  // En la tarjeta sólo cabe un modelo: se descarga el que hubiera.
  await descargar();
  try {
    await correr(lms, ["load", clave, "--identifier", clave, "--context-length", String(contexto), "--parallel", "1", "--ttl", "3600", "-y"], {
      timeout: TOPE_MINIMO_MS,
      signal,
    });
  } catch (e) {
    await descargar();
    throw e;
  }
  return {
    cerrar: descargar,
    async pedir(cuerpo, s, timeoutMs) {
      const salida = await correr(
        CURL(),
        ["-sS", "--max-time", String(Math.round(timeoutMs / 1000)), "-w", "\n%{http_code}", `${base}/v1/chat/completions`, "-H", "Content-Type: application/json", "--data-binary", "@-"],
        { timeout: timeoutMs + 5000, signal: s, entrada: JSON.stringify(cuerpo) },
      );
      const corte = salida.lastIndexOf("\n");
      return { estado: Number(salida.slice(corte + 1)) || 0, texto: salida.slice(0, corte) };
    },
  };
}

export async function preguntarLmStudio(clave: string, prompt: string, op: OpcionesLms): Promise<string | null> {
  const lms = rutaLms();
  if (!lms) return null;
  const limite = AbortSignal.timeout(Math.max(op.timeout, TOPE_MINIMO_MS));
  const signal = op.signal ? AbortSignal.any([op.signal, limite]) : limite;
  const base = `http://127.0.0.1:${PUERTO()}`;
  const contexto = Math.min(32_768, Math.max(8192, 2048 * Math.ceil((prompt.length / 2 + 4096) / 2048)));
  const descargar = () => correr(lms, ["unload", "--all"], { timeout: 60_000 }).catch(() => "");
  let cargado = false;
  try {
    await correr(CURL(), ["-sS", "-f", "--max-time", "5", `${base}/v1/models`], { timeout: 10_000, signal }).catch(() =>
      correr(lms, ["server", "start"], { timeout: 60_000, signal }),
    );
    op.log?.(`Cargando ${clave} (LM Studio)…`);
    const cargar = async (...extra: string[]) => {
      // En la tarjeta sólo cabe un modelo: se descarga el que hubiera.
      await descargar();
      cargado = true;
      await correr(lms, ["load", clave, "--identifier", clave, "--context-length", String(contexto), "--parallel", "1", "--ttl", "600", ...extra, "-y"], {
        timeout: TOPE_MINIMO_MS,
        signal,
      });
    };
    const responder = () => conHarness(prompt, op, signal, contexto, async (entrada, signal) => {
      const cuerpo = {
        model: clave,
        messages: [{ role: "user", content: entrada }],
        // LM Studio no acepta «json_object»: sólo un esquema.
        ...(op.json === false ? {} : { response_format: { type: "json_schema", json_schema: { name: "respuesta", schema: { type: "object" } } } }),
        // Sin «pensar en voz alta»; gpt-oss no admite apagarlo del todo.
        reasoning_effort: /gpt-oss/i.test(clave) ? "low" : "none",
        stream: false,
      };
      const salida = await correr(
        CURL(),
        ["-sS", "--max-time", String(Math.round(Math.max(op.timeout, TOPE_MINIMO_MS) / 1000)), `${base}/v1/chat/completions`, "-H", "Content-Type: application/json", "--data-binary", "@-"],
        { timeout: Math.max(op.timeout, TOPE_MINIMO_MS) + 5000, signal, entrada: JSON.stringify(cuerpo) },
      );
      const d = JSON.parse(salida) as { choices?: { message?: { content?: string } }[]; error?: unknown };
      anotarUso("pc", `lms:${clave}`, { tokens: tokensDeChat(d), fallo: !!d.error });
      if (d.error) throw new Error(JSON.stringify(d.error).slice(0, 200));
      const texto = d.choices?.[0]?.message?.content ?? "";
      if (!texto.trim()) throw new Error("respuesta vacía");
      return texto;
    });
    const seCayo = (e: unknown) => !signal.aborted && SE_CAYO.test((e as Error).message);
    try {
      await cargar();
      return await responder();
    } catch (e) {
      if (!seCayo(e)) throw e;
      op.log?.(`LM Studio: ${(e as Error).message}; pruebo con menos en la tarjeta.`);
    }
    try {
      await cargar("--gpu", PARTE_EN_TARJETA);
      return await responder();
    } catch (e) {
      throw seCayo(e) ? new Error(SIN_MEMORIA_LMS) : e;
    }
  } catch (e) {
    if (op.signal?.aborted) throw op.signal.reason;
    op.log?.(`LM Studio: ${limite.aborted ? "no respondió a tiempo" : (e as Error).message}; sigo con Ollama.`);
    return null;
  } finally {
    // La tarjeta queda libre antes de soltar el candado.
    if (cargado) await descargar();
  }
}
