/**
 * ComfyUI como motor aparte para la sección **Workflows** (HEREDADO.md «ComfyUI»). ComfyUI es GPL-3.0:
 * Geeper no importa su código, lo corre como proceso (`main.py`) y le habla por su API HTTP local.
 *
 *  - **Catálogo**: las plantillas oficiales del hub (paquete `comfyui-workflow-templates` de la versión
 *    instalada, leído con py/comfy_catalogo.py, más las que el paquete no trae: hub-comfy.ts). Las de nodos de pago (`openSource: false`) se muestran
 *    bloqueadas: Geeper es US$0 (decisión del dueño, 2026-11-21).
 *  - **Modelos**: cada workflow dice en sus nodos qué archivos usa y de dónde bajarlos
 *    (`properties.models`: nombre, url, carpeta); se bajan sólo al usarlo.
 *  - **Correr**: los workflows vienen en el formato del editor (con subgrafos). Para no reescribir su
 *    conversión, se abre el editor de ComfyUI en un Chrome sin ventana y se usa la suya
 *    (`app.graphToPrompt()`); el resultado va a `/prompt` y se espera en `/history`.
 */
import type { EntradaIndice, CategoriaIndice } from "./comfyui-tipos";
export type { EntradaIndice, CategoriaIndice } from "./comfyui-tipos";
import { spawn, type ChildProcess } from "node:child_process";
import { randomInt } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { argsAtencionComfyui, atencionInstalada, elegirAtencion } from "./atencion";
import { comandoGpuSolo } from "./gpu-solo";
import COMPLEMENTOS from "./complementos-recetas.json";
import { bajarHub, dirHub, HUB_COMMIT, resolverArchivo, traducirReceta, unirHub } from "./hub-comfy";
import { pausarParaWan, reanudarLuego } from "./liberar-mpt";
import { pythonDeVenv } from "./plataforma";
import { correr, matarArbol, patronComando } from "./proceso";
import { anotarProceso } from "./procesos-largos";
import { abrirNavegador, rutaChrome } from "./navegador";
import { dirDatos, ESTUDIO, GPU_SOLO_BIN, RAIZ_REPO } from "./rutas";
import { HABLADO, LETRA, NEGATIVO } from "./workflows-texto";

export const COMFYUI_DIR = process.env.GEEPER_COMFYUI ?? path.join(ESTUDIO, "ComfyUI");
export const COMFYUI_PYTHON = process.env.GEEPER_COMFYUI_PYTHON ?? pythonDeVenv(path.join(COMFYUI_DIR, "venv"));
/** Los trabajos usan un puerto y el editor abierto a mano otro: nunca chocan. */
export const PUERTO_TRABAJOS = 8189;
export const PUERTO_EDITOR = 8190;

/**
 * El catálogo ya leído (caché). Lo escribe la última prueba de la instalación y se borra al bajar otra
 * versión del código: también es la marca de «la instalación terminó» (UX-06).
 */
export const CACHE_CATALOGO = ".geeper-catalogo.json";
/** Lo que dice `falta` cuando hay código y Python pero la instalación no llegó al final (UX-06). */
export const A_MEDIAS = "La instalación de ComfyUI quedó a medias";

/** Lo mínimo para arrancar `main.py` o leer el catálogo: el código y su Python. */
function faltaBase(dir: string, python: string): string | null {
  if (!existsSync(path.join(dir, "main.py"))) return "ComfyUI no está instalado";
  if (!existsSync(python)) return "Falta el Python de ComfyUI";
  return null;
}

/**
 * Qué falta para usar los workflows (null si nada). Una instalación cortada en los pasos largos (PyTorch,
 * dependencias) deja `main.py` y el Python, pero no la marca del final: entonces está «a medias» y la
 * página vuelve a ofrecer el instalador, que salta lo ya hecho (UX-06).
 */
export function faltaComfyui(dir = COMFYUI_DIR, python = COMFYUI_PYTHON): string | null {
  return faltaBase(dir, python) ?? (existsSync(path.join(dir, CACHE_CATALOGO)) ? null : A_MEDIAS);
}

// ---------------------------------------------------------------------------------------------------
// Catálogo

export interface Workflow {
  id: string;
  titulo: string;
  descripcion: string;
  categoria: string;
  tipo: string;
  etiquetas: string[];
  modelos: string[];
  /** Bytes de los modelos que baja (aprox., del índice). */
  tamano: number;
  /** Corre en esta PC (sin nodos de pago). */
  local: boolean;
  /** Paquetes de nodos de la comunidad que necesita (todavía no se instalan desde Geeper). */
  complementos: string[];
  entradas: { nodo: number; tipo: string; archivo: string | null; medio: string }[];
  /** Nombres de archivo de las miniaturas (se sirven por /api/workflows/archivo). */
  miniaturas: string[];
  fecha: string | null;
  uso: number;
  /** Título en inglés cuando `titulo` está traducido (UX-36); null si no se tradujo. */
  original?: string | null;
  /** Descripción en inglés cuando `descripcion` está traducida. */
  descripcionOriginal?: string;
}

/** Nombres de categoría en español (las que no están, quedan como vienen). */
export const CATEGORIAS: Record<string, string> = {
  Image: "Imágenes",
  Video: "Video",
  "Video Tools": "Herramientas de video",
  "Image Tools": "Herramientas de imagen",
  "3D Model": "3D",
  Audio: "Audio y música",
  "Character & Fashion": "Personajes y moda",
  LLM: "Texto con IA",
  "Product & Ads": "Productos y anuncios",
  "Brand & Design": "Marca y diseño",
  Vector: "Vectores",
  "Node Basics": "Básicos",
};

function miniaturasDe(t: EntradaIndice, archivos: Record<string, string> | null): string[] {
  // Primero las imágenes (algunas miniaturas del hub son .mp4), después los videos y al final el audio.
  // Además de las del índice, la estándar `<nombre>-1.webp`; si el catálogo sabe qué archivos hay,
  // también `<nombre>-2.webp` y, en las de audio, `<nombre>-1.mp3` (UX-25).
  const extra = archivos ? [`${t.name}-2.webp`, `${t.name}-1.png`, ...(t.mediaType === "audio" ? [`${t.name}-1.mp3`] : [])] : [];
  const candidatas = [...new Set([...(t.thumbnail ?? []).map((x) => path.basename(x)), `${t.name}-1.webp`, ...extra])];
  const orden = (x: string) => (/\.(webp|png|jpe?g|gif)$/i.test(x) ? 0 : /\.(mp4|webm)$/i.test(x) ? 1 : 2);
  return candidatas.filter((x) => !archivos || Object.hasOwn(archivos, x)).sort((a, b) => orden(a) - orden(b));
}

function workflowDePlantilla(t: EntradaIndice, categoria: string, archivos: Record<string, string> | null): Workflow {
  const miniaturas = miniaturasDe(t, archivos);
  return {
    id: t.name,
    titulo: t.title ?? t.name,
    descripcion: t.description ?? "",
    categoria,
    tipo: t.mediaType ?? "image",
    etiquetas: t.tags ?? [],
    modelos: (t.models ?? []).filter((m) => m && m !== "None"),
    tamano: t.size ?? 0,
    local: t.openSource !== false && (!t.includeOnDistributions?.length || t.includeOnDistributions.includes("local")),
    // Algunas recetas declaran mal lo que usan (FILM no pide el paquete de FILM): manda la lista revisada.
    complementos: (COMPLEMENTOS as Record<string, string[]>)[t.name] ?? t.requiresCustomNodes ?? [],
    entradas: (t.io?.inputs ?? []).map((x) => ({ nodo: x.nodeId, tipo: x.nodeType, archivo: x.file ?? null, medio: x.mediaType ?? "image" })),
    miniaturas,
    fecha: t.date ?? null,
    uso: t.usage ?? 0,
  };
}

/** Índice + archivos → lista de workflows (función pura). Una plantilla en varias categorías sale una vez. */
export function normalizarCatalogo(indice: CategoriaIndice[], archivos: Record<string, string> = {}): Workflow[] {
  const vistos = new Map<string, Workflow>();
  const conocidos = Object.keys(archivos).length > 0 ? archivos : null;
  for (const c of indice) {
    const categoria = CATEGORIAS[c.title ?? ""] ?? c.title ?? c.category ?? "Otros";
    for (const t of c.templates ?? []) {
      if (!t.name || vistos.has(t.name)) continue;
      vistos.set(t.name, workflowDePlantilla(t, categoria, conocidos));
    }
  }
  return [...vistos.values()];
}

interface CacheCatalogo {
  clave: string;
  workflows: Workflow[];
  archivos: Record<string, string>;
}
const g = globalThis as unknown as {
  __catalogoComfy?: CacheCatalogo;
  __requisitosComfy?: { clave: string; leidas: Promise<{ id: string; entradas: number; modelos: ModeloWorkflow[] }[]> };
};

/** Subirlo cuando cambia cómo se arma el catálogo: invalida las cachés (disco y memoria). */
const FORMATO_CATALOGO = 3;

/** El catálogo de la versión instalada (se calcula una vez por versión del paquete de plantillas). */
export async function leerCatalogo(dir = COMFYUI_DIR, python = COMFYUI_PYTHON): Promise<CacheCatalogo> {
  // La instalación lo lee en su último paso, antes de que exista la marca del final.
  const falta = faltaBase(dir, python);
  if (falta) throw new Error(falta);
  const marca = path.join(dir, ".geeper-commit");
  const hub = path.join(dirHub(dir), "templates", "index.json");
  const clave = `${dir}:${await fs.readFile(marca, "utf8").catch(() => "?")}:${HUB_COMMIT}:${existsSync(hub)}:v${FORMATO_CATALOGO}`;
  if (g.__catalogoComfy?.clave === clave) return g.__catalogoComfy;
  const cache = path.join(dir, CACHE_CATALOGO);
  let datos: { indice: CategoriaIndice[]; archivos: Record<string, string> } | null = null;
  try {
    const c = JSON.parse(await fs.readFile(cache, "utf8")) as { clave: string; indice: CategoriaIndice[]; archivos: Record<string, string> };
    if (c.clave === clave) datos = c;
  } catch {
    /* sin caché */
  }
  if (!datos) {
    const r = await correr(python, ["-I", path.join(RAIZ_REPO, "py", "comfy_catalogo.py")], { cwd: dir, timeout: 120_000, permitirFallo: true });
    const salida = JSON.parse(r.stdout || "{}") as { indice?: CategoriaIndice[]; archivos?: Record<string, string>; error?: string };
    if (!salida.indice) throw new Error(`No pude leer el catálogo de workflows: ${salida.error ?? r.stderr.trim().split("\n").at(-1)}`);
    datos = { indice: salida.indice, archivos: salida.archivos ?? {} };
    // Las recetas del hub que el paquete no trae (código de la comunidad, sólo nube): hub-comfy.ts.
    if (!existsSync(hub)) await bajarHub(dir, datos.archivos).catch(() => null);
    if (existsSync(hub)) {
      const u = unirHub(datos.archivos, JSON.parse(await fs.readFile(hub, "utf8")) as CategoriaIndice[], (repo) => path.join(dirHub(dir), repo), existsSync);
      datos = { indice: u.indice, archivos: u.archivos };
    }
    await fs.writeFile(cache, JSON.stringify({ clave: `${dir}:${await fs.readFile(marca, "utf8").catch(() => "?")}:${HUB_COMMIT}:${existsSync(hub)}:v${FORMATO_CATALOGO}`, ...datos }));
  }
  // Título y descripción en español (UX-36, hub-comfy.ts); el original queda en `original`.
  g.__catalogoComfy = { clave, workflows: normalizarCatalogo(datos.indice, datos.archivos).map((w) => traducirReceta(w)), archivos: datos.archivos };
  return g.__catalogoComfy;
}

export async function leerWorkflowJson(id: string): Promise<GrafoUi> {
  if (!/^[\w.-]+$/.test(id)) throw new Error("Workflow inválido");
  const { archivos } = await leerCatalogo();
  const ruta = archivos[`${id}.json`];
  if (!ruta) throw new Error(`No encuentro el workflow «${id}» en esta versión de ComfyUI`);
  return JSON.parse(await fs.readFile(await resolverArchivo(COMFYUI_DIR, ruta), "utf8")) as GrafoUi;
}

// ---------------------------------------------------------------------------------------------------
// Lo que hay dentro de un workflow (funciones puras)

/**
 * Lo que necesita cada receta de esta PC según su propio archivo, que el catálogo a veces cuenta mal: cuántos archivos
 * pide y si sus modelos ya están en el disco. Los archivos se leen una vez por versión del catálogo; las recetas que
 * todavía no se bajaron del hub no están en el mapa (aquí no se baja nada).
 */
export async function requisitosDeRecetas({ clave, workflows, archivos }: CacheCatalogo): Promise<Map<string, { entradas: number; lista: boolean }>> {
  if (!g.__requisitosComfy || g.__requisitosComfy.clave !== clave) {
    const leidas = Promise.all(workflows.filter((w) => w.local && existsSync(archivos[`${w.id}.json`] ?? "")).map(async (w) => {
      const grafo = await leerWorkflowJson(w.id).catch(() => null);
      return grafo && { id: w.id, entradas: entradasDeReceta(grafo, w.entradas).length, modelos: modelosDeWorkflow(grafo) };
    })).then((l) => l.filter((x) => x !== null));
    g.__requisitosComfy = { clave, leidas };
  }
  return new Map((await g.__requisitosComfy.leidas).map((r) => [r.id, { entradas: r.entradas, lista: r.modelos.length > 0 && estadoModelos(r.modelos).every((m) => m.listo) }]));
}

export interface NodoUi {
  id: number | string;
  type: string;
  title?: string;
  mode?: number;
  widgets_values?: unknown[] | Record<string, unknown>;
  properties?: { models?: { name?: string; url?: string; directory?: string }[]; [k: string]: unknown };
  widgets_values_named?: Record<string, unknown>;
  inputs?: { name?: string; type?: string; link?: number | null; widget?: { name?: string } }[];
  outputs?: { links?: number[] | null }[];
}
/** Un enlace dentro de un subgrafo; `origin_id` -10 es una entrada del subgrafo. */
export interface EnlaceUi {
  id: number;
  origin_id: number | string;
  origin_slot: number;
  target_id: number | string;
  target_slot: number;
}
export interface SubgrafoUi {
  id?: string;
  nodes?: NodoUi[];
  inputs?: { name?: string }[];
  links?: EnlaceUi[];
}
export interface GrafoUi {
  nodes?: NodoUi[];
  definitions?: { subgraphs?: SubgrafoUi[] };
  [k: string]: unknown;
}

export interface ModeloWorkflow {
  nombre: string;
  url: string;
  carpeta: string;
}

/** Los modelos que declaran los nodos (también dentro de subgrafos), sin repetir. Sólo URLs https. */
export function modelosDeWorkflow(w: GrafoUi): ModeloWorkflow[] {
  const todos = [...(w.nodes ?? []), ...(w.definitions?.subgraphs ?? []).flatMap((s) => s.nodes ?? [])];
  const out = new Map<string, ModeloWorkflow>();
  for (const n of todos) {
    if (n.mode === 2 || n.mode === 4) continue; // silenciado o salteado: no se usa
    for (const m of n.properties?.models ?? []) {
      if (!m.name || !m.url || !m.directory) continue;
      if (!/^https:\/\//.test(m.url) || !/^[\w./-]+$/.test(m.directory) || m.directory.includes("..") || m.name.includes("..") || path.isAbsolute(m.name)) continue;
      const clave = `${m.directory}/${m.name}`;
      if (!out.has(clave)) out.set(clave, { nombre: m.name, url: m.url, carpeta: m.directory });
    }
  }
  return [...out.values()];
}

export interface CampoTexto {
  nodo: string;
  indice: number;
  etiqueta: string;
  valor: string;
  /** Instrucciones para la IA que reescribe el pedido (system prompt): sólo para quien sabe. */
  experto?: boolean;
}

const NO_ES_TEXTO = /Note|Math|Json|Resolution|Resize|PathAnimator|Expression/i;
const ES_TEXTO = /Text|Prompt|String|Encode|Lyrics|Caption|TTS|Speech|^PrimitiveNode$|^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const POSITIVO = "Qué quieres que salga";

/** Etiqueta en palabras de la persona para un campo de texto, por el título del nodo. */
export function etiquetaTexto(n: NodoUi): string {
  const t = `${n.title ?? ""} ${n.type}`;
  if (/negative|negativ/i.test(t)) return NEGATIVO;
  if (/lyric/i.test(t)) return LETRA;
  if (/TTS|Speech/.test(n.type)) return HABLADO;
  if (/tag|style|estilo/i.test(t) && /audio|music|ace/i.test(t)) return "Estilo de la música";
  return n.title?.trim() && !/^(CLIP Text Encode.*|Text|String.*|Prompt)$/i.test(n.title.trim()) ? n.title.trim() : POSITIVO;
}

/**
 * A qué entrada llega un nodo siguiendo sus conexiones (función pura): «negative» o «positive» de un
 * sampler, aunque pase antes por otros nodos (un texto → CLIPTextEncode → sampler). null si no llega a ninguna.
 */
function destinoDeConexion(n: NodoUi, nodos: NodoUi[]): "negative" | "positive" | null {
  const vistos = new Set<string>([String(n.id)]);
  let frente = [n];
  for (let salto = 0; salto < 4 && frente.length; salto++) {
    const enlaces = new Set(frente.flatMap((x) => (x.outputs ?? []).flatMap((o) => o.links ?? [])));
    const siguientes: NodoUi[] = [];
    let hallado: "negative" | "positive" | null = null;
    for (const d of nodos) {
      for (const i of d.inputs ?? []) {
        if (i.link == null || !enlaces.has(i.link)) continue;
        // La conexión directa a «positive» manda: Z-Image anula el texto para el negativo con ConditioningZeroOut.
        if (/^positive/i.test(i.name ?? "")) return "positive";
        if (/^negative/i.test(i.name ?? "")) hallado ??= "negative";
        if (!vistos.has(String(d.id))) {
          vistos.add(String(d.id));
          siguientes.push(d);
        }
      }
    }
    if (hallado) return hallado;
    frente = siguientes;
  }
  return null;
}

/** La etiqueta por la conexión (lo que entra por «negative» es lo que no se quiere) y, si no dice nada, por el título. */
function etiquetaPorConexion(n: NodoUi, nodos: NodoUi[]): string {
  const d = destinoDeConexion(n, nodos);
  if (d === "negative") return NEGATIVO;
  if (d === "positive") return /lyric/i.test(`${n.title ?? ""} ${n.type}`) ? LETRA : POSITIVO;
  return etiquetaTexto(n);
}

// Con espacios o en otra escritura (los prompts en chino de Wan no llevan espacios).
const esTextoEditable = (v: unknown): v is string => typeof v === "string" && (/\s/.test(v.trim()) || /[^\u0000-\u024f]/.test(v)) && v.trim().length > 3 && !/\.(png|jpe?g|webp|mp4|wav|mp3|safetensors|gguf)$/i.test(v);
const nodoDeTexto = (n: NodoUi) => n.mode !== 2 && n.mode !== 4 && !NO_ES_TEXTO.test(n.type) && ES_TEXTO.test(n.type) && Array.isArray(n.widgets_values);
/**
 * Qué es un widget por su nombre: lo que no se quiere, la letra, el estilo de la música, un texto, o «no» si
 * no es un texto para la persona (un modelo, una atención, la tonalidad…). null si el nombre no dice nada.
 */
export function claseDeWidget(nombre: string): "negativo" | "letra" | "estilo" | "texto" | "no" | null {
  const k = nombre.toLowerCase();
  if (/negative/.test(k)) return "negativo";
  if (/lyric/.test(k)) return "letra";
  if (/^tags$|style/.test(k)) return "estilo";
  if (/text|prompt|positive|caption|description|^(value|string)(_\d+)?$/.test(k)) return "texto";
  return /name|attention|scale|language|mode|sampler|scheduler|method|device|precision|format|dtype|model|key|control|seed/.test(k) ? "no" : null;
}

const INSTRUCCIONES = "Instrucciones para la IA que mejora tu pedido";
/** Un system prompt: lo dice su título o empieza como uno («You are…», «# … Prompt …»). */
const esInstruccion = (t: CampoTexto) =>
  /system|task.?prompt|template|rewrite/i.test(t.etiqueta) || /^\s*(you are|reason in the thinking|#[^\n]*prompt)/i.test(t.valor);

/** Separa el id del subgrafo y el del nodo de adentro (`<subgrafo>:<nodo>`). */
const SEP = ":";

/**
 * El nombre del widget de cada valor, cuando el workflow lo dice: `widgets_values_named` del nodo o, en
 * el nodo de afuera de un subgrafo, `properties.proxyWidgets` ([nodo de adentro o "-1", widget]).
 */
function nombreDeValor(n: NodoUi, i: number): string | null {
  const nombrados = n.widgets_values_named && Object.keys(n.widgets_values_named);
  if (nombrados && Array.isArray(n.widgets_values) && nombrados.length === n.widgets_values.length) return nombrados[i] ?? null;
  const proxy = n.properties?.proxyWidgets;
  if (Array.isArray(proxy) && Array.isArray(proxy[i])) return String((proxy[i] as unknown[])[1] ?? "") || null;
  return (n.inputs ?? []).filter((x) => x.widget)[i]?.name ?? null;
}

/** Su texto llega por un cable desde otro nodo de adentro: lo que tiene escrito no se usa (lo lista ese otro nodo). */
const llegaPorCable = (n: NodoUi, s?: SubgrafoUi) =>
  (n.inputs ?? []).some((i) => i.widget && i.type === "STRING" && i.link != null && !s?.links?.some((l) => l.id === i.link && String(l.origin_id) === "-10"));

/** Si el subgrafo recibe un valor desde afuera, su propio valor ya no se usa. */
function recibeValorExterno(n: NodoUi, s: SubgrafoUi, instancias: NodoUi[]): boolean {
  const desdeAfuera = (n.inputs ?? []).filter((i) => i.widget).map((i) => s.links?.find((l) => l.id === i.link && String(l.origin_id) === "-10")).filter((l) => !!l);
  return desdeAfuera.some((l) => {
    const nombre = s.inputs?.[l.origin_slot]?.name;
    return instancias.some((x) => (Array.isArray(x.widgets_values) && x.widgets_values.length > 0) || (x.inputs ?? []).some((i) => i.name === nombre && i.link != null));
  });
}

function ordenarCampos(out: CampoTexto[]): CampoTexto[] {
  // Lo que se quiere primero: quien escribe en el primer campo no pide justo lo que no quiere. Las
  // instrucciones para la IA que mejora el pedido van al final, aparte.
  const marcados = out.map((t) => (esInstruccion(t) ? { ...t, etiqueta: INSTRUCCIONES, experto: true } : t));
  const orden = (t: CampoTexto) => (t.experto ? 2 : t.etiqueta === NEGATIVO ? 1 : 0);
  return marcados.map((t, i) => ({ t, i })).sort((a, b) => orden(a.t) - orden(b.t) || a.i - b.i).map((x) => x.t);
}

/**
 * Los textos que la persona puede cambiar (no las notas), también los de adentro de los subgrafos (UX-11).
 * Un subgrafo cuyo nodo de afuera no guarda valores (Z-Image-Turbo) usa los de su nodo de adentro: ése es el
 * campo. Si el de afuera sí los guarda, mandan los de afuera (así carga ComfyUI los subgrafos). La etiqueta
 * sale de la conexión: lo que entra por «negative» es «Lo que NO quieres que aparezca», y va al final.
 */
export function textosDeWorkflow(w: GrafoUi): CampoTexto[] {
  const out: CampoTexto[] = [];
  const subgrafos = w.definitions?.subgraphs ?? [];
  const todos = [...(w.nodes ?? []), ...subgrafos.flatMap((s) => s.nodes ?? [])];

  const esDeTexto = (n: NodoUi) => nodoDeTexto(n) || (subgrafos.some((x) => x.id === n.type) && ES_TEXTO.test(n.type));
  /** El nodo de adentro que recibe un valor del nodo de afuera de un subgrafo (el de texto, si hay varios). */
  const nodoDeAdentro = (n: NodoUi, i: number): { nodo: NodoUi; nodos: NodoUi[] } | null => {
    const s = subgrafos.find((x) => x.id === n.type);
    if (!s) return null;
    const proxy = n.properties?.proxyWidgets;
    const directo = Array.isArray(proxy) && Array.isArray(proxy[i]) ? String((proxy[i] as unknown[])[0]) : "-1";
    let destinos: string[] = directo !== "-1" ? [directo] : [];
    if (!destinos.length) {
      const ranura = s.inputs?.findIndex((x) => x.name === nombreDeValor(n, i)) ?? -1;
      destinos = ranura >= 0 ? (s.links ?? []).filter((x) => String(x.origin_id) === "-10" && x.origin_slot === ranura).map((x) => String(x.target_id)) : [];
    }
    const nodos = destinos.map((d) => s.nodes?.find((x) => String(x.id) === d)).filter((x): x is NodoUi => !!x);
    const nodo = nodos.find(esDeTexto) ?? nodos[0];
    return nodo ? { nodo, nodos: s.nodes ?? [] } : null;
  };

  /** La etiqueta de un valor, o null si ese valor no es un texto para la persona (un modelo, un modo…). */
  const etiquetaDeValor = (n: NodoUi, i: number, nodos: NodoUi[]): string | null => {
    const nombre = nombreDeValor(n, i);
    const clase = nombre ? claseDeWidget(nombre) : null;
    if (clase === "no") return null;
    if (clase === "negativo") return NEGATIVO;
    if (clase === "letra") return LETRA;
    if (clase === "estilo") return "Estilo de la música";
    const adentro = nodoDeAdentro(n, i);
    if (adentro && !esDeTexto(adentro.nodo)) return clase === "texto" ? POSITIVO : null;
    return adentro ? etiquetaPorConexion(adentro.nodo, adentro.nodos) : etiquetaPorConexion(n, nodos);
  };

  const agregar = (n: NodoUi, nodos: NodoUi[], clave: string) => {
    (n.widgets_values as unknown[]).forEach((v, i) => {
      if (!esTextoEditable(v)) return;
      const etiqueta = etiquetaDeValor(n, i, nodos);
      if (etiqueta) out.push({ nodo: clave, indice: i, etiqueta, valor: v });
    });
  };

  for (const n of w.nodes ?? []) if (nodoDeTexto(n) && !llegaPorCable(n)) agregar(n, w.nodes ?? [], String(n.id));
  for (const s of subgrafos) {
    if (!s.id) continue;
    const instancias = todos.filter((n) => n.type === s.id && n.mode !== 2 && n.mode !== 4);
    if (!instancias.length) continue;
    for (const n of s.nodes ?? []) {
      if (!nodoDeTexto(n) || llegaPorCable(n, s)) continue;
      if (recibeValorExterno(n, s, instancias)) continue;
      agregar(n, s.nodes ?? [], `${s.id}${SEP}${n.id}`);
    }
  }
  return ordenarCampos(out);
}

/** Notas del autor (MarkdownNote / Note), para «Cómo se usa» (vienen en inglés). */
export function notasDeWorkflow(w: GrafoUi): string[] {
  return (w.nodes ?? [])
    .filter((n) => /Note/.test(n.type) && Array.isArray(n.widgets_values) && typeof n.widgets_values[0] === "string")
    .map((n) => String((n.widgets_values as unknown[])[0]).trim())
    .filter(Boolean)
    .slice(0, 4);
}

export interface Cambios {
  textos?: { nodo: string; indice: number; valor: string }[];
  /** Archivos ya copiados a `ComfyUI/input/`: el nodo de carga apunta a ese nombre. */
  archivos?: { nodo: number | string; nombre: string }[];
}

/** Los nodos que reciben algo de `n`, dentro de la misma lista. */
function siguientesDe(n: NodoUi, nodos: NodoUi[]): NodoUi[] {
  const enlaces = new Set((n.outputs ?? []).flatMap((o) => o.links ?? []));
  return nodos.filter((d) => (d.inputs ?? []).some((i) => i.link != null && enlaces.has(i.link)));
}

/** Si lo que sale de `n` llega a algún nodo encendido (un nodo salteado, modo 4, deja pasar; uno silenciado, no). */
function llegaAlgo(n: NodoUi, nodos: NodoUi[], vistos = new Set<NodoUi>()): boolean {
  return siguientesDe(n, nodos).some((d) => {
    if (vistos.has(d)) return false;
    vistos.add(d);
    return d.mode === 2 ? false : d.mode === 4 ? llegaAlgo(d, nodos, vistos) : true;
  });
}

const MEDIO_DE: Record<string, string> = { LoadImage: "image", LoadVideo: "video", LoadAudio: "audio" };

/**
 * Los archivos que la receta usa de verdad (función pura). El catálogo nombra a veces los de una variante apagada
 * dentro del mismo workflow: ésos no se piden, y en su lugar van los de la variante encendida. Un nodo de carga
 * salteado que sí llega a la receta es opcional: se enciende al subir el archivo (`aplicarCambios`).
 */
export function entradasDeReceta(w: GrafoUi, declaradas: Workflow["entradas"]): (Workflow["entradas"][number] & { opcional: boolean })[] {
  const nodos = w.nodes ?? [];
  const nodoDe = (id: number) => nodos.find((n) => String(n.id) === String(id));
  const usadas = declaradas.filter((e) => {
    const n = nodoDe(e.nodo);
    return !n || llegaAlgo(n, nodos);
  });
  const otras = usadas.length === declaradas.length ? [] : nodos
    .filter((n) => MEDIO_DE[n.type] && n.mode !== 2 && n.mode !== 4 && !declaradas.some((e) => String(e.nodo) === String(n.id)) && llegaAlgo(n, nodos))
    .map((n) => ({ nodo: Number(n.id), tipo: n.type, archivo: Array.isArray(n.widgets_values) ? String(n.widgets_values[0] ?? "") || null : null, medio: MEDIO_DE[n.type]! }));
  return [...usadas, ...otras].map((e) => ({ ...e, opcional: nodoDe(e.nodo)?.mode === 4 }));
}

/** Enciende un nodo de carga salteado y los salteados que lo unen con la receta. */
function encender(n: NodoUi, nodos: NodoUi[]): void {
  if (n.mode !== 4) return;
  n.mode = 0;
  for (const d of siguientesDe(n, nodos)) encender(d, nodos);
}

/** Pone una semilla nueva en cada nodo del pedido (formato de la API): «Crear otra» da otro resultado (función pura). */
export function conSemillasNuevas(api: Record<string, unknown>, azar: () => number = () => randomInt(2 ** 32)): Record<string, unknown> {
  const copia = structuredClone(api) as Record<string, { inputs?: Record<string, unknown> }>;
  for (const { inputs } of Object.values(copia)) for (const k of ["seed", "noise_seed"]) if (typeof inputs?.[k] === "number") inputs[k] = azar();
  return copia;
}

/** El workflow con los textos y archivos de la persona (función pura; no toca el original). */
export function aplicarCambios(w: GrafoUi, c: Cambios): GrafoUi {
  const copia = structuredClone(w);
  const porId = new Map((copia.nodes ?? []).map((n) => [String(n.id), n]));
  // Los textos de adentro de un subgrafo vienen como «<subgrafo>:<nodo>» (UX-11).
  for (const s of copia.definitions?.subgraphs ?? []) for (const n of s.nodes ?? []) if (s.id) porId.set(`${s.id}${SEP}${n.id}`, n);
  for (const t of c.textos ?? []) {
    const n = porId.get(t.nodo);
    if (!n || !Array.isArray(n.widgets_values) || typeof n.widgets_values[t.indice] !== "string") throw new Error(`El campo de texto ${t.nodo}/${t.indice} ya no existe en este workflow`);
    n.widgets_values[t.indice] = t.valor;
  }
  for (const a of c.archivos ?? []) {
    const n = porId.get(String(a.nodo));
    if (!n) throw new Error(`El workflow no tiene el nodo ${a.nodo} para tu archivo`);
    encender(n, copia.nodes ?? []);
    if (Array.isArray(n.widgets_values)) n.widgets_values[0] = a.nombre;
    else if (n.widgets_values && typeof n.widgets_values === "object") {
      const k = Object.keys(n.widgets_values).find((x) => /file|image|video|audio/i.test(x)) ?? Object.keys(n.widgets_values)[0];
      if (k) (n.widgets_values as Record<string, unknown>)[k] = a.nombre;
    } else n.widgets_values = [a.nombre];
  }
  return copia;
}

export interface EstadoModelo extends ModeloWorkflow {
  listo: boolean;
  ruta: string;
}

export function estadoModelos(modelos: ModeloWorkflow[], dir = COMFYUI_DIR): EstadoModelo[] {
  return modelos.map((m) => {
    const ruta = path.join(dir, "models", m.carpeta, m.nombre);
    return { ...m, ruta, listo: existsSync(ruta) };
  });
}

// ---------------------------------------------------------------------------------------------------
// Servidor

export interface Servidor {
  url: string;
  hijo: ChildProcess;
  detener: () => Promise<void>;
}

/**
 * Cuánta RAM deja libre ComfyUI (función pura). De fábrica suelta sus modelos con ~2 GB libres; en Linux, earlyoom
 * cierra el programa más grande antes, al bajar del 10 %, y el trabajo moría a la mitad. Con esto suelta antes.
 */
export function argsMemoriaComfyui(totalBytes = os.totalmem(), plataforma = process.platform): string[] {
  if (plataforma !== "linux") return [];
  return ["--cache-ram", String(Math.min(12, Math.max(4, Math.round((totalBytes / 1024 ** 3) * 0.3))))];
}

/** Si ComfyUI ya no está, lo dice en palabras simples: una señal de afuera es casi siempre falta de memoria RAM. */
export function exigirComfyuiVivo(hijo: Pick<ChildProcess, "exitCode" | "signalCode">): void {
  if (hijo.signalCode || [137, 143].includes(hijo.exitCode ?? 0)) throw new Error("La computadora se quedó sin memoria RAM y el trabajo se cerró. Cierra programas o pestañas que no uses y vuelve a intentar.");
  if (hijo.exitCode !== null) throw new Error("ComfyUI se cerró en medio del trabajo (¿sin memoria?). Mira el registro.");
}

/**
 * Arranca `main.py` en 127.0.0.1 y espera a que responda. La IA de MPT (~10 GB de RAM) queda pausada mientras vive:
 * con gpu-solo o, donde no está (la app y Geeper en vivo), con liberar-mpt.ts. Quien llama ya tiene la tarjeta.
 *
 * `nodos`: argumentos de nodos extra (argsNodos de nodos-comfy.ts). Por defecto no carga ninguno:
 * el código de la comunidad sólo corre cuando el workflow lo pide y la persona lo permitió.
 */
export async function arrancarComfyui(op: { puerto: number; gpuSolo?: boolean; arranqueMs?: number; log?: (l: string) => void; signal?: AbortSignal; dir?: string; python?: string; nodos?: string[] }): Promise<Servidor> {
  const dir = op.dir ?? COMFYUI_DIR;
  const python = op.python ?? COMFYUI_PYTHON;
  const falta = faltaBase(dir, python);
  if (falta) throw new Error(falta);
  const args = [path.join(dir, "main.py"), "--listen", "127.0.0.1", "--port", String(op.puerto), "--disable-auto-launch", "--output-directory", path.join(dir, "output"), ...argsAtencionComfyui(elegirAtencion(atencionInstalada(python))), ...argsMemoriaComfyui(), ...(op.nodos ?? ["--disable-all-custom-nodes"])];
  const conGpuSolo = op.gpuSolo ?? existsSync(GPU_SOLO_BIN);
  // `gpuSolo: false` es el editor abierto a mano: ése no pausa nada.
  const pausarMpt = !conGpuSolo && op.gpuSolo === undefined;
  if (pausarMpt) await pausarParaWan(op.log).catch(() => []);
  const c = conGpuSolo ? comandoGpuSolo(python, args) : { cmd: python, args };
  const hijo = spawn(c.cmd, c.args, { cwd: dir, env: { ...process.env, PYTHONUNBUFFERED: "1", PYTHONIOENCODING: "utf-8", PYTHONUTF8: "1" }, detached: process.platform !== "win32", windowsHide: true });
  // «close»: el hijo salió y nadie más (un Python que siguiera vivo) tiene abierta su salida.
  let salio = false;
  hijo.once("close", () => {
    salio = true;
    if (pausarMpt) reanudarLuego();
  });
  anotarProceso(hijo, "ComfyUI");
  let salida = "";
  // Con gpu-solo, el plazo de arranque cuenta desde que tiene la tarjeta («gpu-solo: pausados»), no desde
  // que hace fila: si la tarjeta lleva más de 5 min ocupada, el workflow sólo esperaba su turno (GPU-08).
  let desde: number | null = conGpuSolo ? null : Date.now();
  const leer = (d: Buffer) => {
    const t = d.toString();
    if (desde === null && t.includes("gpu-solo: pausados")) desde = Date.now();
    salida = (salida + t).slice(-200_000);
    for (const l of t.split(/\r?\n/)) if (l.trim()) op.log?.(l.trimEnd());
  };
  hijo.stdout?.on("data", leer);
  hijo.stderr?.on("data", leer);
  const url = `http://127.0.0.1:${op.puerto}`;
  // Todo el grupo (gpu-lock, gpu-solo y Python). Con gpu-solo, el SIGKILL va sólo al Python: matar su bash
  // antes del `trap` dejaría apagada la IA de MPT (WRK-03).
  const detener = async () => {
    if (salio) return;
    const cerrado = new Promise<void>((ok) => {
      const t = setTimeout(ok, 10_000);
      hijo.once("close", () => {
        clearTimeout(t);
        ok();
      });
    });
    matarArbol(hijo, { graciaMs: 8000, patronDuro: conGpuSolo ? patronComando(python) : undefined });
    await cerrado;
  };
  const ARRANQUE_MS = op.arranqueMs ?? 5 * 60_000;
  // Tope de la fila por si gpu-solo nunca avisa: una hora.
  const topeFila = Date.now() + 60 * 60_000;
  while (desde === null ? Date.now() < topeFila : Date.now() < desde + ARRANQUE_MS) {
    if (op.signal?.aborted) {
      await detener();
      throw new Error("Cancelado");
    }
    if (hijo.exitCode !== null) throw new Error(`ComfyUI se cerró al arrancar.\n\n${salida.split("\n").slice(-12).join("\n")}`);
    try {
      const r = await fetch(`${url}/system_stats`, { signal: AbortSignal.timeout(2000) });
      if (r.ok) return { url, hijo, detener };
    } catch {
      /* todavía no */
    }
    await new Promise((ok) => setTimeout(ok, 1500));
  }
  await detener();
  throw new Error(`ComfyUI no respondió en 5 minutos.\n\n${salida.split("\n").slice(-12).join("\n")}`);
}

/**
 * Convierte el workflow del editor al formato de la API con el propio editor de ComfyUI (subgrafos, nodos
 * salteados, reroutes y widgets quedan como los resuelve ComfyUI). Necesita el servidor andando.
 */
export async function aFormatoApi(url: string, w: GrafoUi): Promise<Record<string, unknown>> {
  const pw = await import("playwright-core");
  const nav = await abrirNavegador(() => pw.chromium.launch({ executablePath: rutaChrome() }));
  try {
    const ctx = await nav.newContext();
    await ctx.addInitScript({ content: "window.__name = (f) => f;" });
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: "load", timeout: 120_000 });
    await page.waitForFunction(() => {
      const a = (window as unknown as { app?: { graph?: unknown; graphToPrompt?: unknown } }).app;
      return !!a?.graph && typeof a.graphToPrompt === "function";
    }, undefined, { timeout: 120_000 });
    const api = await page.evaluate(async (grafo) => {
      const app = (window as unknown as { app: { loadGraphData: (g: unknown, limpiar?: boolean, restaurar?: boolean) => Promise<void>; graphToPrompt: () => Promise<{ output: Record<string, unknown> }> } }).app;
      await app.loadGraphData(grafo, true, false);
      return (await app.graphToPrompt()).output;
    }, w as unknown as Record<string, unknown>);
    if (!api || !Object.keys(api).length) throw new Error("El editor de ComfyUI no devolvió nada para ejecutar (¿al workflow le faltan nodos?).");
    return api;
  } finally {
    await nav.close().catch(() => {});
  }
}

export interface Salida {
  archivo: string;
  subcarpeta: string;
  tipo: string;
  /** output: lo que guardó (SaveImage…); temp: una vista previa (PreviewImage), sólo si no guardó nada. */
  carpeta: "output" | "temp";
}

/**
 * Los archivos que dejó un prompt (de `/history/<id>`), sin repetir. Si el workflow no guarda nada y sólo
 * muestra vistas previas (PreviewImage, como el de quitar el fondo), se usan esas.
 */
export function salidasDeHistorial(h: unknown): Salida[] {
  const out: Salida[] = [];
  const outputs = (h as { outputs?: Record<string, Record<string, unknown>> } | undefined)?.outputs ?? {};
  for (const nodo of Object.values(outputs)) {
    for (const [clave, lista] of Object.entries(nodo)) {
      if (!Array.isArray(lista)) continue;
      for (const x of lista as { filename?: string; subfolder?: string; type?: string }[]) {
        const carpeta = x?.type ?? "output";
        if (x && typeof x.filename === "string" && (carpeta === "output" || carpeta === "temp")) out.push({ archivo: x.filename, subcarpeta: x.subfolder ?? "", tipo: clave, carpeta });
      }
    }
  }
  const guardadas = out.filter((x) => x.carpeta === "output");
  const elegidas = guardadas.length ? guardadas : out;
  return elegidas.filter((x, i) => elegidas.findIndex((y) => y.archivo === x.archivo && y.subcarpeta === x.subcarpeta && y.carpeta === x.carpeta) === i);
}

/** Carpeta de resultados de los workflows en ~/geeper-data. */
export const dirResultados = () => path.join(dirDatos(), "workflows");
