/**
 * Los modelos disponibles de cada tarea y el que la persona eligió (se guarda en la base, por tarea).
 * «auto» es lo que Geeper hacía antes de haber selector: no cambia nada hasta que la persona elige.
 */
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { basaltInstalado } from "./basalt-local";
import { modeloChatgptValido, modelosDeChatgpt, rutaCodex } from "./chatgpt-texto";
import { nombreConVersion } from "./claude-version";
import { haySuscripcionClaude, MODELO_CLAUDE_PROPIO, MODELOS_CLAUDE_TEXTO } from "./claude-texto";
import { DEEPSEEK_LIBRE, deepseekLibreDisponible, LLAMA_MODELO, LLAMA_SERVER, llamaDisponible, MODELO_BASALT, QWEN4_CODIGO, qwen4CodigoDisponible } from "./llama-local";
import { modelosLmStudio, type ModeloLms } from "./lmstudio-local";
import { MAGNITUDE_AUTO, magnitudeInstalado, modeloGrandeEnDisco, modelosEnDisco, modelosMagnitude, nombreMagnitude, PREFIJO_MAGNITUDE } from "./magnitude-local";
import { TAREAS_IA, type OpcionModelo, type TareaIa } from "@/lib/modelos-ia-tareas";
import { CATEGORIAS_IMAGEN, MODELOS_IMAGEN, nombreOpcionImagen } from "@/lib/modelos-imagen";
import { claveNvidia, MODELOS_NEMOTRON, type NivelNube } from "./nemotron";
import { correr } from "@/lib/proceso";

const AUTO: OpcionModelo = { id: "auto", nombre: "Automático (recomendado)" };
const CLAUDE: OpcionModelo[] = [{ id: "auto", nombre: "Automático: el que tengas puesto en Claude Code" }, { id: "opus", nombre: "Claude Opus" }, { id: "sonnet", nombre: "Claude Sonnet" }, { id: "haiku", nombre: "Claude Haiku" }];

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

/** Los GGUF que puede abrir llama.cpp (sin los borradores ni las otras partes de un modelo partido). */
function ggufInstalados(): string[] {
  if (!existsSync(LLAMA_SERVER)) return [];
  const dir = path.dirname(LLAMA_MODELO);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(".gguf") && !f.endsWith("-borrador.gguf") && !/-(?!00001)\d{5}-of-\d{5}\.gguf$/.test(f)).sort();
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
  return `${base.replace(/^Gpt Oss/, "GPT-OSS")}${/q4/i.test(clave) ? variante : ""}${/abliterated|uncensored|heretic/i.test(clave) ? " · sin censura" : ""}`;
}

/** Lo que LM Studio suma: sin el Qwen4 normal (va por basalt) ni lo que llama.cpp ya ofrece. */
export function soloDeLms(modelos: ModeloLms[], gguf: string[], conBasalt: boolean): OpcionModelo[] {
  return modelos
    .filter((m) => !gguf.includes(m.archivo) && !(conBasalt && m.clave === "qwen4-35b-a3b"))
    .map((m) => ({ id: `lms:${m.clave}`, nombre: `${nombreLms(m.clave)} (en esta PC, LM Studio)` }));
}

/** Con internet, qué usa «Automático» en cada tarea (el `nube` de su pedirJson). Las demás son locales. */
const AUTO_NUBE: Partial<Record<TareaIa, NivelNube>> = {
  titulos: "rapido", publicacion: "rapido", ganchos: "rapido", asistente: "rapido", "ideas-tema": "rapido",
  anuncios: "pensar", lanzamiento: "pensar", programas: "pensar", "ideas-3d": "pensar",
};

// Orden de la lista: primero lo que mejor se acopla al tipo de tarea.
const LOCAL_AGIL = /^gguf:Qwen3\.8.*IQ3/i;
const RESTO = [/^lms:huihui/i, /^lms:.*qwen4.*abliterated/i, /^lms:.*gemma-4-26b/i, /^gguf:/, /^lms:openai/, /^lms:/, /^ollama:/];
const MAGNITUDE = /^magnitude:/;
const ORDEN: Record<"pensar" | "rapido" | "local", RegExp[]> = {
  pensar: [/^nube:pensar/, /^nube:rapido/, /^claude:/, /^chatgpt:/, /^basalt:/, MAGNITUDE, LOCAL_AGIL, ...RESTO],
  rapido: [/^nube:rapido/, /^nube:pensar/, /^claude:/, /^chatgpt:/, LOCAL_AGIL, /^basalt:/, MAGNITUDE, ...RESTO],
  local: [LOCAL_AGIL, /^basalt:/, MAGNITUDE, ...RESTO],
};

/** El perfil de una tarea; en escenas manda la calidad. */
const perfil = (tarea: TareaIa) => AUTO_NUBE[tarea] ?? (tarea === "escenas" ? "pensar" : "local");

/** «Automático» primero y luego del que mejor se acopla al que menos (pura). */
export function ordenar(opciones: OpcionModelo[], como: keyof typeof ORDEN): OpcionModelo[] {
  const rango = (id: string) => {
    if (id === "auto") return -1;
    const i = ORDEN[como].findIndex((r) => r.test(id));
    return i < 0 ? ORDEN[como].length : i;
  };
  return [...opciones].sort((a, b) => rango(a.id) - rango(b.id));
}

export const GRUPOS_TEXTO = {
  rapidos: "Rápidos: títulos, ideas y textos cortos",
  capaces: "Más capaces: guiones y textos largos",
  libres: "Sin censura: sólo si otro se niega",
} as const;

/**
 * Del más eficiente al menos (respuesta más rápida por la calidad que da), con su grupo. Medido en esta
 * PC: basalt da 160-220 tok/s con Qwen4 35B-A3B; el Qwen3.8 27B a 3 bits, ~60 con MTP; Nemotron
 * Lightning responde en segundos por internet.
 */
const EFICIENCIA_TEXTO: readonly (readonly [RegExp, keyof typeof GRUPOS_TEXTO])[] = [
  [/abliterated|uncensored|heretic|huihui/i, "libres"],
  [/^nube:rapido/, "rapidos"],
  [/^claude:haiku/, "rapidos"],
  [/^chatgpt:.*mini/i, "rapidos"],
  [LOCAL_AGIL, "rapidos"],
  [/^lms:.*e[24]b/i, "rapidos"],
  [/^ollama:.*(:e?[1-9]b|:1[0-4]b)/i, "rapidos"],
  [/^basalt:/, "capaces"],
  [/^nube:pensar/, "capaces"],
  [/^gguf:/, "capaces"],
  [/^lms:.*qwen4/i, "capaces"],
  [/^claude:sonnet/, "capaces"],
  [/^chatgpt:/, "capaces"],
  [/^claude:opus/, "capaces"],
  // Magnitude lee del disco los expertos de un modelo de 180B: el más lento de todos.
  [/^magnitude:/, "capaces"],
  [/^lms:/, "capaces"],
  [/^ollama:/, "capaces"],
];
const ORDEN_LIBRES = [/qwen4/i, /e4b|26b/i];

/** «Automático» arriba; el resto, por grupo de uso y del más eficiente al menos (pura y estable). */
export function agruparTexto(opciones: readonly OpcionModelo[]): OpcionModelo[] {
  const grupos = Object.keys(GRUPOS_TEXTO) as (keyof typeof GRUPOS_TEXTO)[];
  const clase = (o: OpcionModelo) => {
    const i = EFICIENCIA_TEXTO.findIndex(([r]) => r.test(o.id));
    const g = i < 0 ? "capaces" : EFICIENCIA_TEXTO[i]![1];
    const dentro = g === "libres" ? (ORDEN_LIBRES.findIndex((r) => r.test(o.id)) + ORDEN_LIBRES.length + 1) % (ORDEN_LIBRES.length + 1) : i < 0 ? EFICIENCIA_TEXTO.length : i;
    return { g, rango: grupos.indexOf(g) * 1000 + dentro };
  };
  const auto = opciones.filter((o) => o.id === "auto");
  const resto = opciones.filter((o) => o.id !== "auto").map((o, n) => ({ o, n, ...clase(o) }));
  resto.sort((a, b) => a.rango - b.rango || a.n - b.n);
  return [...auto, ...resto.map(({ o, g }) => ({ ...o, grupo: GRUPOS_TEXTO[g] }))];
}

/** «Qwen3.8-27B-UD-IQ3_S.gguf» → «Qwen3.8 27B (rápido)». */
export function nombreGguf(archivo: string): string {
  const base = archivo.replace(/\.gguf$/, "");
  const nombre = nombreLms(base.replace(/-(UD-)?I?Q\d.*$/i, "").toLowerCase());
  return /IQ\d/i.test(base) ? `${nombre} · rápido` : nombre;
}

/** El nombre de «Automático»: siempre dice con qué modelo se va a generar. */
function nombreAuto(tarea: TareaIa): string {
  const nube = AUTO_NUBE[tarea];
  if (nube && claveNvidia()) return `Automático: ${MODELOS_NEMOTRON[nube].nombre} (internet)`;
  if (tarea === "guion") return "Automático: el de MoneyPrinterTurbo (Qwen3.8 27B)";
  if (!llamaDisponible()) return "Automático: la IA de Docker";
  const largo = basaltInstalado() ? "; Qwen4 35B si el pedido es largo" : magnitudeInstalado() ? "; Magnitude si el pedido es largo" : "";
  return `Automático: ${nombreGguf(path.basename(LLAMA_MODELO))}${largo}`;
}

/**
 * Los de Magnitude: el más capaz («auto») y cada modelo que tenga completo en el disco, aunque el servicio esté
 * apagado (se prende al usarlo). Con el servicio abierto se suman los que ofrezca y no estén en el disco.
 */
export async function opcionesMagnitude(): Promise<OpcionModelo[]> {
  const ids = await modelosMagnitude();
  if (!ids.length && !magnitudeInstalado()) return [];
  const disco = magnitudeInstalado() ? modelosEnDisco() : [];
  const otros = ids.filter((id) => !disco.some((m) => id.toLowerCase().includes(m.clave)));
  return [
    { id: MAGNITUDE_AUTO, nombre: `Magnitude: ${modeloGrandeEnDisco() ?? "el más grande que tengas"} (en esta PC; tarda más, piensa mejor)` },
    ...disco.map((m) => ({ id: `${PREFIJO_MAGNITUDE}${m.clave}`, nombre: `${m.nombre} (en esta PC, Magnitude)` })),
    ...otros.map((id) => ({ id: `${PREFIJO_MAGNITUDE}${id}`, nombre: `${nombreMagnitude(id)} (en esta PC, Magnitude)` })),
  ];
}

/** Los modelos que corren en esta PC con basalt, Magnitude, llama.cpp o LM Studio. */
export async function modelosLocales(como: keyof typeof ORDEN = "pensar"): Promise<OpcionModelo[]> {
  const archivos = ggufInstalados();
  const conBasalt = basaltInstalado();
  return ordenar([
    ...(conBasalt ? [{ id: MODELO_BASALT, nombre: "Qwen4 35B (en esta PC, rápido y capaz)" }] : []),
    ...(await opcionesMagnitude()),
    ...(deepseekLibreDisponible() ? [{ id: DEEPSEEK_LIBRE, nombre: "DeepSeek V4.1 Flash 1214 Abliterated (en esta PC)" }] : []),
    ...(qwen4CodigoDisponible() ? [{ id: QWEN4_CODIGO, nombre: "Qwen4 35B Coding (en esta PC, para programar)" }] : []),
    ...archivos.map((f) => ({ id: `gguf:${f}`, nombre: `${nombreGguf(f)} (en esta PC)` })),
    ...soloDeLms(await modelosLmStudio(), archivos, conBasalt),
  ], como);
}

/** Claude con la suscripción de la persona (sólo si tiene la sesión iniciada en Claude Code). */
export async function modelosClaude(): Promise<OpcionModelo[]> {
  if (!(await haySuscripcionClaude())) return [];
  return MODELOS_CLAUDE_TEXTO.map((m) => ({ id: `claude:${m.valor}`, nombre: `${nombreConVersion(m.valor, m.nombre)} (internet, tu suscripción)` }));
}

/** ChatGPT con la suscripción de la persona (sólo si tiene la sesión de ChatGPT iniciada en Codex). */
export async function modelosChatgpt(): Promise<OpcionModelo[]> {
  const modelos = await modelosDeChatgpt();
  if (!modelos.length) return [];
  return [
    { id: "chatgpt:auto", nombre: "ChatGPT: el que Codex usa por defecto (internet, tu suscripción)" },
    ...modelos.map((m) => ({ id: `chatgpt:${m.slug}`, nombre: `${m.nombre} (internet, tu suscripción de ChatGPT)` })),
  ];
}

/** Los de esta PC que entienden imágenes. Los maneja Codex (sin iniciar sesión): sin él no se ofrecen. */
export async function modelosQueVen(): Promise<OpcionModelo[]> {
  if (!rutaCodex()) return [];
  const conBasalt = basaltInstalado();
  return [
    ...(conBasalt ? [{ id: MODELO_BASALT, nombre: "Qwen4 35B (en esta PC, nada sale de ella)" }] : []),
    ...soloDeLms((await modelosLmStudio()).filter((m) => m.ve), [], conBasalt),
  ];
}

export async function opcionesDe(tarea: TareaIa): Promise<OpcionModelo[]> {
  const t = TAREAS_IA[tarea];
  // El asistente de programas: Claude Code o Codex, cada uno con la suscripción de la persona, o un modelo de esta PC.
  if (t.tipo === "claude") return [...CLAUDE, ...(await modelosChatgpt()), ...(await modelosQueVen())];
  if (t.tipo === "fijo") return [{ id: "auto", nombre: t.nombre }];
  if (t.tipo === "imagen") {
    const { estadoModelos, instalacionWan2gp, faltaEnInstalacion } = await import("@/lib/wan2gp");
    const i = instalacionWan2gp();
    // Sin Wan2GP sólo queda la de MoneyPrinterTurbo.
    if (faltaEnInstalacion(i)) return [{ id: "auto", nombre: t.nombre }];
    const estado = estadoModelos(i, MODELOS_IMAGEN);
    return [
      { id: "auto", nombre: t.nombre },
      // Los de internet sólo con la clave de NVIDIA (si no, fallarían al usarlos).
      ...MODELOS_IMAGEN.filter((m) => estado[m.id] !== "no-existe" && (!m.nube || claveNvidia())).map((m) => ({ id: `imagen:${m.id}`, nombre: nombreOpcionImagen(m, estado[m.id] === "listo" || !!m.nube), grupo: CATEGORIAS_IMAGEN[m.categoria] })),
    ];
  }
  const nube: OpcionModelo[] =
    t.nube && claveNvidia()
      ? (["pensar", "rapido"] as const).map((n) => ({ id: `nube:${n}`, nombre: `${MODELOS_NEMOTRON[n].nombre} (internet, gratis)` }))
      : [];
  const auto = { ...AUTO, nombre: nombreAuto(tarea) };
  // El de programar sólo se ofrece en ShadyAI: aquí las tareas son de escribir.
  const gguf = (await modelosLocales(perfil(tarea))).filter((m) => m.id !== QWEN4_CODIGO);
  if ("soloGguf" in t) return agruparTexto([auto, ...gguf]);
  const ollama = (await ollamaInstalados()).map((m) => ({ id: `ollama:${m}`, nombre: `${m} (en esta PC, con Docker)` }));
  // Claude sale de la PC: sólo en las tareas que admiten internet.
  const [claude, chatgpt] = t.nube ? await Promise.all([modelosClaude(), modelosChatgpt()]) : [[], []];
  return agruparTexto(ordenar([auto, ...nube, ...claude, ...chatgpt, ...gguf, ...ollama], perfil(tarea)));
}

export async function modeloElegido(tarea: TareaIa): Promise<string> {
  try {
    const { db } = await import("@/lib/db");
    return (await db.sistema.findUnique({ where: { clave: clave(tarea) } }))?.valor ?? "auto";
  } catch {
    // Sin base (pruebas, scripts): como siempre.
    return "auto";
  }
}

export async function elegirModelo(tarea: TareaIa, modelo: string): Promise<void> {
  if (!(await opcionesDe(tarea)).some((o) => o.id === modelo)) throw new Error("Ese modelo no está disponible.");
  const { db } = await import("@/lib/db");
  await db.sistema.upsert({ where: { clave: clave(tarea) }, create: { clave: clave(tarea), valor: modelo }, update: { valor: modelo } });
}

/** El modelo de imagen elegido para la tarea (id de modelos-imagen.ts); null = «Automático». */
export async function imagenElegida(tarea: TareaIa): Promise<string | null> {
  const e = await modeloElegido(tarea);
  if (TAREAS_IA[tarea].tipo !== "imagen") return null;
  const id = e.startsWith("imagen:") ? e.slice("imagen:".length) : null;
  return id && MODELOS_IMAGEN.some((m) => m.id === id) ? id : null;
}

/** El GGUF elegido para lo que sólo corre en llama.cpp; undefined = el de siempre. */
export async function ggufElegido(tarea: TareaIa): Promise<string | undefined> {
  return rutaDe(await modeloElegido(tarea), { ollama: "" }).gguf ?? undefined;
}

export interface Ruta {
  /** Preguntar primero a Nemotron; undefined = no salir de la PC. */
  nube?: NivelNube;
  /** Modelo de Claude, con la suscripción de la persona. */
  claude?: string;
  /** Modelo de ChatGPT (por Codex), con la suscripción de la persona. */
  chatgpt?: string;
  /** Modelo concreto: ruta de un GGUF, `lms:<clave>`, `basalt:qwen4` o `magnitude:<id>`; null = ir directo a Ollama. */
  gguf?: string | null;
  /** Modelo de Ollama. */
  ollama: string;
}

/** Traduce lo elegido a qué motor usar (pura). `porDefecto` es lo que la tarea hacía sin elegir. */
export function rutaDe(elegido: string, porDefecto: { nube?: NivelNube; ollama: string }): Ruta {
  if (elegido === DEEPSEEK_LIBRE || elegido === QWEN4_CODIGO) return { gguf: elegido, ollama: porDefecto.ollama };
  const [tipo, ...resto] = elegido.split(":");
  const valor = resto.join(":");
  if (tipo === "nube" && (valor === "pensar" || valor === "rapido")) return { nube: valor, ollama: porDefecto.ollama };
  if (tipo === "gguf" && valor && !valor.includes("/")) return { gguf: path.join(path.dirname(LLAMA_MODELO), valor), ollama: porDefecto.ollama };
  if (tipo === "claude" && (MODELOS_CLAUDE_TEXTO.some((m) => m.valor === valor) || MODELO_CLAUDE_PROPIO.test(valor))) return { claude: valor, ollama: porDefecto.ollama };
  if (tipo === "chatgpt" && modeloChatgptValido(valor)) return { chatgpt: valor, ollama: porDefecto.ollama };
  if (elegido === MODELO_BASALT || ((tipo === "lms" || tipo === "magnitude") && /^[\w.@/][\w.@/:-]*$/.test(valor))) return { gguf: elegido, ollama: porDefecto.ollama };
  if (tipo === "ollama" && valor) return { gguf: null, ollama: valor };
  return { ...porDefecto };
}
