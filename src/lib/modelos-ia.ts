/**
 * Los modelos disponibles de cada tarea y el que la persona eligió (se guarda en la base, por tarea).
 * «auto» es lo que Geeper hacía antes de haber selector: no cambia nada hasta que la persona elige.
 */
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { basaltInstalado } from "./basalt-local";
import { LLAMA_MODELO, LLAMA_SERVER, MODELO_BASALT } from "./llama-local";
import { modelosLmStudio, type ModeloLms } from "./lmstudio-local";
import { TAREAS_IA, type OpcionModelo, type TareaIa } from "./modelos-ia-tareas";
import { claveNvidia, MODELOS_NEMOTRON, type NivelNube } from "./nemotron";
import { correr } from "./proceso";

const AUTO: OpcionModelo = { id: "auto", nombre: "Automático (recomendado)" };
const CLAUDE: OpcionModelo[] = [AUTO, { id: "opus", nombre: "Claude Opus" }, { id: "sonnet", nombre: "Claude Sonnet" }, { id: "haiku", nombre: "Claude Haiku" }];

const clave = (tarea: TareaIa) => `modelo.${tarea}`;

/** Los modelos de texto del Ollama de MPT; vacío si Docker o MPT están apagados. */
async function ollamaInstalados(): Promise<string[]> {
  try {
    const r = await correr("docker", ["exec", "mpt-ollama", "ollama", "list"], { permitirFallo: true, timeout: 8000 });
    if (r.codigo !== 0) return [];
    return r.stdout.split("\n").slice(1).map((l) => l.split(/\s+/)[0] ?? "").filter(Boolean);
  } catch {
    return [];
  }
}

/** Los GGUF que puede abrir llama.cpp (sin los borradores de decodificación especulativa). */
function ggufInstalados(): string[] {
  if (!existsSync(LLAMA_SERVER)) return [];
  const dir = path.dirname(LLAMA_MODELO);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(".gguf") && !f.endsWith("-borrador.gguf")).sort();
}

/** «gemma-4-26b-a4b-it-uncensored-heretic» → «Gemma 4 26B · sin censura». */
export function nombreLms(clave: string): string {
  const base = clave
    .replace(/^.*\//, "")
    .replace(/-?(abliterated|uncensored|heretic)(-ud)?|-a\d+b|-it\b|-qat/gi, "")
    .replace(/@.*$/, "")
    .split("-")
    .map((p) => (/^\d+(\.\d+)?[a-z]$/i.test(p) ? p.toUpperCase() : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(" ");
  const variante = clave.includes("@") ? " (más fino, más lento)" : "";
  return `${base}${/q4/i.test(clave) ? variante : ""}${/abliterated|uncensored|heretic/i.test(clave) ? " · sin censura" : ""}`;
}

/** Lo que LM Studio suma: sin el Qwen4 normal (va por basalt) ni lo que llama.cpp ya ofrece. */
export function soloDeLms(modelos: ModeloLms[], gguf: string[], conBasalt: boolean): OpcionModelo[] {
  return modelos
    .filter((m) => !gguf.includes(m.archivo) && !(conBasalt && m.clave === "qwen4-35b-a3b"))
    .map((m) => ({ id: `lms:${m.clave}`, nombre: `${nombreLms(m.clave)} (en esta PC, LM Studio)` }));
}

/** Los modelos que corren en esta PC con basalt, llama.cpp o LM Studio. */
export async function modelosLocales(): Promise<OpcionModelo[]> {
  const archivos = ggufInstalados();
  const conBasalt = basaltInstalado();
  return [
    ...(conBasalt ? [{ id: MODELO_BASALT, nombre: "Qwen4 35B (en esta PC, el más capaz)" }] : []),
    ...archivos.map((f) => ({ id: `gguf:${f}`, nombre: `${f.replace(/\.gguf$/, "")} (en esta PC)` })),
    ...soloDeLms(await modelosLmStudio(), archivos, conBasalt),
  ];
}

export async function opcionesDe(tarea: TareaIa): Promise<OpcionModelo[]> {
  const t = TAREAS_IA[tarea];
  if (t.tipo === "claude") return CLAUDE;
  if (t.tipo === "fijo") return [{ id: "auto", nombre: t.nombre }];
  const nube: OpcionModelo[] =
    t.nube && claveNvidia()
      ? (["pensar", "rapido"] as const).map((n) => ({ id: `nube:${n}`, nombre: `${MODELOS_NEMOTRON[n].nombre} (internet, gratis)` }))
      : [];
  const gguf = await modelosLocales();
  if ("soloGguf" in t) return [AUTO, ...gguf];
  const ollama = (await ollamaInstalados()).map((m) => ({ id: `ollama:${m}`, nombre: `${m} (en esta PC, con Docker)` }));
  return [AUTO, ...nube, ...gguf, ...ollama];
}

export async function modeloElegido(tarea: TareaIa): Promise<string> {
  try {
    const { db } = await import("./db");
    return (await db.sistema.findUnique({ where: { clave: clave(tarea) } }))?.valor ?? "auto";
  } catch {
    // Sin base (pruebas, scripts): como siempre.
    return "auto";
  }
}

export async function elegirModelo(tarea: TareaIa, modelo: string): Promise<void> {
  if (!(await opcionesDe(tarea)).some((o) => o.id === modelo)) throw new Error("Ese modelo no está disponible.");
  const { db } = await import("./db");
  await db.sistema.upsert({ where: { clave: clave(tarea) }, create: { clave: clave(tarea), valor: modelo }, update: { valor: modelo } });
}

/** El GGUF elegido para lo que sólo corre en llama.cpp; undefined = el de siempre. */
export async function ggufElegido(tarea: TareaIa): Promise<string | undefined> {
  return rutaDe(await modeloElegido(tarea), { ollama: "" }).gguf ?? undefined;
}

export interface Ruta {
  /** Preguntar primero a Nemotron; undefined = no salir de la PC. */
  nube?: NivelNube;
  /** Modelo concreto: ruta de un GGUF, `lms:<clave>` o `basalt:qwen4`; null = ir directo a Ollama. */
  gguf?: string | null;
  /** Modelo de Ollama. */
  ollama: string;
}

/** Traduce lo elegido a qué motor usar (pura). `porDefecto` es lo que la tarea hacía sin elegir. */
export function rutaDe(elegido: string, porDefecto: { nube?: NivelNube; ollama: string }): Ruta {
  const [tipo, ...resto] = elegido.split(":");
  const valor = resto.join(":");
  if (tipo === "nube" && (valor === "pensar" || valor === "rapido")) return { nube: valor, ollama: porDefecto.ollama };
  if (tipo === "gguf" && valor && !valor.includes("/")) return { gguf: path.join(path.dirname(LLAMA_MODELO), valor), ollama: porDefecto.ollama };
  if (elegido === MODELO_BASALT || (tipo === "lms" && /^[\w.@/][\w.@/-]*$/.test(valor))) return { gguf: elegido, ollama: porDefecto.ollama };
  if (tipo === "ollama" && valor) return { gguf: null, ollama: valor };
  return { ...porDefecto };
}
