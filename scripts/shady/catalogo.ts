/**
 * El catálogo de modelos nuevos del servicio de ShadyAI (la lógica pura está en src/servicios/shady/catalogo-modelos.ts):
 * consulta cada fuente cada 6 horas, guarda lo visto en ~/.local/share/shady/catalogo-modelos.json, suma al
 * selector lo que la persona agrega y baja los GGUF de Hugging Face a la carpeta de modelos de esta PC
 * (sólo red y disco; no usa la tarjeta). Un GGUF partido se une en un solo archivo al terminar.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { haySuscripcionClaude, MODELOS_CLAUDE_TEXTO } from "../../src/servicios/claude-texto";
import { modelosDeChatgpt } from "../../src/servicios/chatgpt-texto";
import { LLAMA_MODELO, LLAMA_SERVER } from "../../src/servicios/llama-local";
import { claveNvidia } from "../../src/servicios/nemotron";
import {
  actualizarFuente, cambiarAgregado, claudeYaEnLista, elegirArchivoHf, esNuevo, estadoVacio, filtrarHf, FUENTES, idsClaude,
  leerEstadoCatalogo, nombreClaude, nombreModelo, nvidiaConversa, ordenarPorFecha, tocaRevisar,
  type Entrada, type EstadoCatalogo, type Fuente, type ModeloHf, type VarianteHf,
} from "../../src/servicios/shady/catalogo-modelos";

const DATOS = path.join(os.homedir(), ".local", "share", "shady");
const RUTA = path.join(DATOS, "catalogo-modelos.json");
const RUTA_V1 = path.join(DATOS, "catalogo-nvidia.json");
const DIR_GGUF = path.dirname(LLAMA_MODELO);
const UNIR = path.join(path.dirname(LLAMA_SERVER), "llama-gguf-split");
/** Lo más grande que se ofrece bajar: con la tarjeta de 16 GB y los expertos en la RAM, ~26 GB todavía andan bien. */
const LIMITE_GB = Number(process.env.GEEPER_GGUF_MAX_GB ?? 26);
const AUTORES_HF = ["unsloth"];

function leer(ruta: string): EstadoCatalogo | null {
  try {
    return existsSync(ruta) ? leerEstadoCatalogo(JSON.parse(readFileSync(ruta, "utf8"))) : null;
  } catch {
    return null;
  }
}
let estado: EstadoCatalogo = leer(RUTA) ?? leer(RUTA_V1) ?? estadoVacio(new Date().toISOString());
function guardar() {
  try {
    mkdirSync(DATOS, { recursive: true });
    writeFileSync(RUTA, JSON.stringify(estado));
  } catch (e) {
    console.warn("[shady] no pude guardar el catálogo de modelos", e);
  }
}

/** Lo último que trajo cada fuente (en memoria; se vuelve a pedir al reiniciar). */
const actuales: Partial<Record<Fuente, Entrada[]>> = {};
const revisando = new Set<Fuente>();

async function json<T>(url: string, init?: RequestInit): Promise<T | null> {
  try {
    const r = await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Lo que trae cada fuente ahora, o null si no se pudo (sin cuenta, sin clave o sin conexión). */
const CONSULTAR: Record<Fuente, () => Promise<Entrada[] | null>> = {
  async claude() {
    if (!(await haySuscripcionClaude())) return null;
    try {
      const r = await fetch("https://docs.claude.com/en/docs/about-claude/models/overview.md", { signal: AbortSignal.timeout(20_000) });
      if (!r.ok) return null;
      return idsClaude(await r.text()).map((id) => ({ id, nombre: nombreClaude(id) }));
    } catch {
      return null;
    }
  },
  async chatgpt() {
    const m = await modelosDeChatgpt();
    return m.length ? m.map((x) => ({ id: x.slug, nombre: x.nombre })) : null;
  },
  async nvidia() {
    const k = claveNvidia()?.clave;
    if (!k) return null;
    const d = await json<{ data?: { id?: unknown }[] }>("https://integrate.api.nvidia.com/v1/models", { headers: { Authorization: `Bearer ${k}` } });
    if (!d) return null;
    return (d.data ?? []).map((m) => String(m.id ?? "")).filter(nvidiaConversa).map((id) => ({ id, nombre: nombreModelo(id) }));
  },
  async huggingface() {
    const listas = await Promise.all(AUTORES_HF.map((a) => json<ModeloHf[]>(`https://huggingface.co/api/models?author=${a}&filter=gguf&sort=createdAt&direction=-1&limit=60`)));
    if (listas.every((l) => !l)) return null;
    const elegidos = filtrarHf(listas.flatMap((l) => l ?? []), new Date()).slice(0, 24);
    const conArchivo = await Promise.all(elegidos.map(async (m): Promise<Entrada> => {
      const arbol = await json<{ path: string; size?: number; type: string }[]>(`https://huggingface.co/api/models/${m.id}/tree/main?recursive=true`);
      const v = arbol ? elegirArchivoHf(arbol.filter((f) => f.type === "file").map((f) => ({ path: f.path, size: f.size ?? 0 })), LIMITE_GB) : null;
      variantes.set(m.id, v);
      return { id: m.id, nombre: nombreModelo(m.id), fecha: m.createdAt, ...(v ? { archivo: v.final, gb: v.gb } : {}) };
    }));
    return conArchivo;
  },
};
const variantes = new Map<string, VarianteHf | null>();

async function revisar(fuente: Fuente, forzar = false): Promise<void> {
  if (revisando.has(fuente) || (!forzar && actuales[fuente] && !tocaRevisar(estado, fuente, new Date()))) return;
  revisando.add(fuente);
  try {
    const entradas = await CONSULTAR[fuente]();
    if (!entradas) return;
    actuales[fuente] = entradas;
    estado = actualizarFuente(estado, fuente, entradas, new Date().toISOString());
    guardar();
  } finally {
    revisando.delete(fuente);
  }
}
const revisarTodo = (forzar = false) => Promise.all(FUENTES.map((f) => revisar(f, forzar)));

// ---- Bajar un GGUF de Hugging Face ----

interface Bajada { id: string; final: string; hechos: number; total: number; error?: string; proceso?: ChildProcess }
let bajada: Bajada | null = null;
const enPc = (final?: string) => !!final && existsSync(path.join(DIR_GGUF, final));

function correrHasta(cmd: string, args: string[]): Promise<number> {
  return new Promise((ok) => {
    const p = spawn(cmd, args, { stdio: "ignore" });
    if (bajada) bajada.proceso = p;
    p.on("close", (c) => ok(c ?? 1));
    p.on("error", () => ok(1));
  });
}

async function bajar(id: string, v: VarianteHf): Promise<void> {
  const tmp = path.join(DIR_GGUF, ".bajando", v.final.replace(/\.gguf$/, ""));
  mkdirSync(tmp, { recursive: true });
  bajada = { id, final: v.final, hechos: 0, total: Math.round(v.gb * 1e9) };
  const vigilar = setInterval(() => {
    if (!bajada) return;
    let n = 0;
    for (const p of v.partes) {
      const f = path.join(tmp, path.basename(p));
      for (const c of [f, `${f}.parte`]) if (existsSync(c)) n += statSync(c).size;
    }
    bajada.hechos = n;
  }, 2000);
  try {
    for (const p of v.partes) {
      const destino = path.join(tmp, path.basename(p));
      if (existsSync(destino)) continue;
      // -C - sigue donde quedó si se cortó; se renombra sólo al terminar entera.
      const codigo = await correrHasta("curl", ["-fL", "--retry", "5", "-C", "-", "-o", `${destino}.parte`, `https://huggingface.co/${id}/resolve/main/${p}`]);
      if (codigo !== 0) throw new Error("La descarga se cortó. Pulsa «Bajar» otra vez y sigue donde quedó.");
      renameSync(`${destino}.parte`, destino);
    }
    const primera = path.join(tmp, path.basename(v.partes[0]!));
    if (v.partes.length > 1) {
      if (!existsSync(UNIR)) throw new Error("Falta la herramienta de llama.cpp para unir las partes.");
      const codigo = await correrHasta(UNIR, ["--merge", primera, path.join(tmp, v.final)]);
      if (codigo !== 0) throw new Error("No pude unir las partes del modelo.");
    } else renameSync(primera, path.join(tmp, v.final));
    renameSync(path.join(tmp, v.final), path.join(DIR_GGUF, v.final));
    rmSync(tmp, { recursive: true, force: true });
    bajada = null;
  } catch (e) {
    if (bajada) bajada.error = e instanceof Error ? e.message : String(e);
  } finally {
    clearInterval(vigilar);
    if (bajada) bajada.proceso = undefined;
  }
}

// ---- Lo que ve la persona ----

export interface ModeloVista {
  id: string;
  nombre: string;
  desde: string;
  /** La fecha es la real de publicación (si no, cuándo lo vio Geeper). */
  fechaReal: boolean;
  nuevo: boolean;
  /** agregar / quitar: suma o saca del selector; ya: ya está en la lista; bajar / bajando / en-pc / no-cabe: Hugging Face. */
  accion: "agregar" | "quitar" | "ya" | "bajar" | "bajando" | "en-pc" | "no-cabe";
  gb?: number;
  avance?: number;
  error?: string;
}

function vistaDe(fuente: Fuente): { id: Fuente; disponible: boolean; nuevos: number; modelos: ModeloVista[] } {
  const entradas = actuales[fuente] ?? [];
  const f = estado.fuentes[fuente];
  const claudeYa = fuente === "claude" ? claudeYaEnLista(entradas.map((x) => x.id), MODELOS_CLAUDE_TEXTO.map((m) => m.valor)) : new Set<string>();
  const modelos = ordenarPorFecha(entradas.map((x): ModeloVista => {
    const nuevo = esNuevo(estado, fuente, x.id);
    const desde = x.fecha ?? f?.vistos[x.id] ?? new Date().toISOString();
    const base = { id: x.id, nombre: x.nombre, desde, fechaReal: !!x.fecha || (f?.vistos[x.id] ?? "") > (f?.base ?? ""), nuevo };
    if (fuente === "huggingface") {
      if (bajada?.id === x.id) return { ...base, accion: bajada.error ? "bajar" : "bajando", gb: x.gb, avance: bajada.total ? bajada.hechos / bajada.total : 0, ...(bajada.error ? { error: bajada.error } : {}) };
      return { ...base, accion: !x.archivo ? "no-cabe" : enPc(x.archivo) ? "en-pc" : "bajar", gb: x.gb };
    }
    if (fuente === "chatgpt" || claudeYa.has(x.id)) return { ...base, accion: "ya" };
    return { ...base, accion: estado.agregados.includes(`${fuente}:${x.id}`) ? "quitar" : "agregar" };
  }));
  return { id: fuente, disponible: !!actuales[fuente], nuevos: modelos.filter((m) => m.nuevo).length, modelos };
}

/** La lista completa, por fuente (revisa las que toque antes de responder). */
export async function vistaCatalogo() {
  await revisarTodo();
  const fuentes = FUENTES.map(vistaDe);
  return { fuentes, nuevos: fuentes.reduce((n, f) => n + f.nuevos, 0) };
}

/** Cuántos nuevos hay sin ver; de paso revisa en segundo plano lo que toque (para el estado, sin esperar). */
export function nuevosCatalogo(): number {
  void revisarTodo();
  return FUENTES.reduce((n, f) => n + vistaDe(f).nuevos, 0);
}

/** Lo que suma al selector «Modelo»: los agregados de Claude y NVIDIA (los GGUF bajados ya salen solos). */
export function opcionesCatalogo(): { id: string; nombre: string }[] {
  const nombre = (id: string) => (id.startsWith("claude:") ? `${nombreClaude(id.slice(7))} (internet, tu suscripción)` : `${nombreModelo(id.slice(7))} (internet, gratis)`);
  return estado.agregados.filter((id) => (id.startsWith("nvidia:") ? !!claveNvidia() : true)).map((id) => ({ id, nombre: nombre(id) }));
}

const Pedido = z.object({ fuente: z.enum(FUENTES), id: z.string().regex(/^[\w.-]+(\/[\w.-]+)?$/) });

/** Las rutas /catalogo…; null si no es una de ellas. */
export async function atenderCatalogo(metodo: string, ruta: string, cuerpo: () => Promise<unknown>): Promise<[number, unknown] | null> {
  if (metodo === "GET" && ruta === "/catalogo") return [200, await vistaCatalogo()];
  if (metodo === "POST" && ruta === "/catalogo/revisar") {
    await revisarTodo(true);
    return [200, await vistaCatalogo()];
  }
  if (metodo === "POST" && ruta === "/catalogo/visto") {
    estado = { ...estado, avisado: new Date().toISOString() };
    guardar();
    return [200, { ok: true }];
  }
  if (metodo === "POST" && (ruta === "/catalogo/agregar" || ruta === "/catalogo/quitar")) {
    const p = Pedido.parse(await cuerpo());
    if (p.fuente !== "claude" && p.fuente !== "nvidia") return [400, { error: "Ése se agrega solo." }];
    if (!estado.fuentes[p.fuente]?.vistos[p.id]) return [404, { error: "Ese modelo no está en la lista." }];
    estado = cambiarAgregado(estado, `${p.fuente}:${p.id}`, ruta.endsWith("agregar"));
    guardar();
    return [200, await vistaCatalogo()];
  }
  if (metodo === "POST" && ruta === "/catalogo/bajar") {
    const p = Pedido.parse(await cuerpo());
    if (p.fuente !== "huggingface") return [400, { error: "Sólo se bajan los de Hugging Face." }];
    if (bajada && !bajada.error) return [409, { error: "Ya se está bajando otro modelo: espera a que termine." }];
    const v = variantes.get(p.id);
    if (!v) return [404, { error: "Ese modelo no tiene una versión que quepa en esta PC." }];
    bajada = null;
    void bajar(p.id, v);
    return [200, await vistaCatalogo()];
  }
  if (metodo === "POST" && ruta === "/catalogo/cancelar") {
    bajada?.proceso?.kill();
    bajada = null;
    return [200, await vistaCatalogo()];
  }
  return null;
}
