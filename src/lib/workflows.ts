/**
 * Correr un workflow de ComfyUI (trabajo `workflow.correr`, usa toda la GPU). Pasos: bajar los modelos
 * que falten → copiar los archivos de la persona a `ComfyUI/input/` → poner sus textos → arrancar
 * ComfyUI → convertir con su editor → `/prompt` → esperar en `/history` → copiar lo que salió a
 * `~/geeper-data/workflows/<corrida>/` → apagar ComfyUI. Lógica de ComfyUI en comfyui.ts.
 */
import { randomBytes } from "node:crypto";
import { createWriteStream, existsSync, statSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import {
  aFormatoApi, aplicarCambios, arrancarComfyui, COMFYUI_DIR, conSemillasNuevas, dirResultados, estadoModelos, exigirComfyuiVivo, leerCatalogo, leerWorkflowJson, modelosDeWorkflow, PUERTO_TRABAJOS, salidasDeHistorial, textosDeWorkflow,
  type ModeloWorkflow, type Workflow,
} from "./comfyui";
import { tomarGpu } from "./gpu";
import { resolverArchivo } from "./hub-comfy";
import { argsNodos, fijadoDe, infoNodos, instalarNodo } from "./nodos-comfy";
import type { Contexto } from "./pasos";
import { GPU_SOLO_BIN } from "./rutas";
import { SECCIONES_RECETA } from "./workflows-objetivos";
import { bytesPorBajar } from "./workflows-texto";
import { exigirEspacio } from "./espacio";

export { entradasSinArchivo, hayEjemplo, REINTENTABLES, textoFaltaArchivo, trabajoPorCorrida, tuArchivo } from "./workflows-texto";

const TextosPedido = z.array(z.object({ nodo: z.string().max(80), indice: z.number().int().min(0).max(200), valor: z.string().max(5000) })).max(20);

export const PedidoWorkflow = z.object({
  workflow: z.string().regex(/^[\w.-]+$/),
  textos: TextosPedido.default([]),
  /** Archivos ya subidos a la carpeta de la corrida: nodo de carga → nombre del archivo. */
  archivos: z.array(z.object({ nodo: z.union([z.number(), z.string()]), nombre: z.string().regex(/^[\w.-]+$/) })).max(10).default([]),
});
export type PedidoWorkflow = z.infer<typeof PedidoWorkflow>;

export const Corrida = z.object({
  seccion: z.enum(SECCIONES_RECETA).optional(),
  id: z.string(),
  workflow: z.string(),
  titulo: z.string(),
  creada: z.string(),
  estado: z.enum(["preparada", "hecha", "fallida"]),
  salidas: z.array(z.object({ archivo: z.string(), tipo: z.enum(["imagen", "video", "audio", "otro"]) })).default([]),
  segundos: z.number().optional(),
  error: z.string().optional(),
  /** Los textos que la persona cambió en la receta, para «Editar» (las corridas viejas no lo traen). */
  textos: TextosPedido.optional(),
});
export type Corrida = z.infer<typeof Corrida>;

export const dirCorrida = (id: string) => {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error("Corrida inválida");
  return path.join(dirResultados(), id);
};

export function nuevaCorrida(workflow: string) {
  return `${new Date().toISOString().slice(0, 10)}-${workflow.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}-${randomBytes(3).toString("hex")}`;
}

export function tipoDeArchivo(nombre: string): Corrida["salidas"][number]["tipo"] {
  const e = path.extname(nombre).toLowerCase();
  if ([".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(e)) return "imagen";
  if ([".mp4", ".webm", ".mov", ".mkv"].includes(e)) return "video";
  if ([".wav", ".mp3", ".flac", ".ogg", ".m4a"].includes(e)) return "audio";
  return "otro";
}

/**
 * Por qué no se puede correr aquí (null si se puede). `decir` dice en otro idioma el motivo de cada complemento
 * (sin él, en español); el resto de la frase lo dice quien la muestra («servidor.frases»).
 */
export function bloqueo(w: Workflow, decir: (motivo: string) => string = (m) => m): string | null {
  if (!w.local) return "Usa servicios de pago de la nube de Comfy: está bloqueado (Geeper funciona gratis, en esta PC).";
  const malos = w.complementos.map((c) => ({ c, ...fijadoDe(c) })).filter((x) => !x.fijado);
  if (malos.length) return `Usa código de la comunidad que Geeper no instala por seguridad: ${malos.map((m) => `${m.c} (${decir(m.motivo ?? "").replace(/\.$/, "").toLowerCase()})`).join("; ")}.`;
  return null;
}

/**
 * Aviso para recetas que corren pero no conviene usar en serio (función pura). MiniMax H3: licencia propia
 * por revisar y pensado para mucha más memoria que 16 GB (decisión del dueño: sólo experimental).
 */
export function aviso(w: Workflow): string | null {
  if (w.modelos.some((m) => /minimax\s*h3/i.test(m)) || /minimax\s*h3/i.test(w.titulo)) {
    return "Experimental: la licencia de MiniMax H3 está por revisar y pide mucha más memoria que esta tarjeta. No lo uses en videos que vayas a publicar o vender.";
  }
  return null;
}

/** La corrida que terminó bien (función pura): sin el error de un intento anterior (retoque de UX-30). */
export function corridaHecha(base: Corrida, salidas: Corrida["salidas"], segundos: number): Corrida {
  const { error: _viejo, ...resto } = base;
  void _viejo;
  return { ...resto, estado: "hecha", salidas, segundos };
}

export async function escribirCorrida(c: Corrida) {
  const dir = dirCorrida(c.id);
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, "corrida.json"), JSON.stringify(Corrida.parse(c), null, 2));
}

export async function leerCorrida(id: string): Promise<Corrida | null> {
  try {
    return Corrida.parse(JSON.parse(await fs.readFile(path.join(dirCorrida(id), "corrida.json"), "utf8")));
  } catch {
    return null;
  }
}

/** Los archivos que la persona subió a una corrida: nodo de carga → nombre (función de disco, sin fallar). */
export async function entradasDeCorrida(id: string): Promise<{ nodo: number; nombre: string }[]> {
  let nombres: string[] = [];
  try {
    nombres = await fs.readdir(path.join(dirCorrida(id), "entradas"));
  } catch {
    return [];
  }
  return nombres.flatMap((n) => {
    const m = /^entrada-(\d+)\.[a-z0-9]+$/.exec(n);
    return m ? [{ nodo: Number(m[1]), nombre: n }] : [];
  });
}

export async function listarCorridas(): Promise<Corrida[]> {
  let ids: string[] = [];
  try {
    ids = await fs.readdir(dirResultados());
  } catch {
    return [];
  }
  const out: Corrida[] = [];
  for (const id of ids) {
    const c = await leerCorrida(id).catch(() => null);
    if (c) out.push(c);
  }
  return out.sort((a, b) => b.creada.localeCompare(a.creada));
}

export interface AvanceWorkflow {
  etapa: string;
  avance: number;
}

/** Bytes libres en el disco de `dir` (o del primer padre que exista); null si no se puede saber. */
export async function espacioLibre(dir: string): Promise<number | null> {
  let d = path.resolve(dir);
  while (!existsSync(d) && path.dirname(d) !== d) d = path.dirname(d);
  try {
    const s = await fs.statfs(d);
    return s.bavail * s.bsize;
  } catch {
    return null;
  }
}

/** Sin recibir nada en este tiempo, la bajada se da por cortada y sigue donde iba. */
const BAJADA_QUIETA_MS = 60_000;
const INTENTOS_BAJADA = 5;

/** Un error que otro intento no arregla. */
class BajadaImposible extends Error {}

/**
 * Baja un archivo a `destino` (vía .part, para no dejar uno a medias con el nombre bueno). Si la red se corta o
 * se queda quieta, sigue desde donde iba.
 */
export async function bajarModelo(url: string, destino: string, alAvanzar: (bajado: number, total: number) => void, signal?: AbortSignal, op: { esperaMs?: number; quietaMs?: number } = {}) {
  await fs.mkdir(path.dirname(destino), { recursive: true });
  const parte = `${destino}.part`;
  await fs.rm(parte, { force: true });
  try {
    for (let intento = 1; ; intento++) {
      try {
        await bajarTramo(url, destino, parte, alAvanzar, signal, op.quietaMs ?? BAJADA_QUIETA_MS);
        break;
      } catch (e) {
        if (signal?.aborted || e instanceof BajadaImposible || (e as NodeJS.ErrnoException).code === "ENOSPC" || intento >= INTENTOS_BAJADA) throw e;
        await new Promise((ok) => setTimeout(ok, (op.esperaMs ?? 3000) * intento));
      }
    }
    await fs.rename(parte, destino);
  } catch (e) {
    // Una bajada que no pudo terminar (red, disco lleno, cancelada) no deja el .part ocupando lugar (DSC-05).
    await fs.rm(parte, { force: true }).catch(() => {});
    throw e;
  }
}

/** Baja a `parte` lo que le falta; falla si se corta antes del final. */
async function bajarTramo(url: string, destino: string, parte: string, alAvanzar: (bajado: number, total: number) => void, signal: AbortSignal | undefined, quietaMs: number) {
  const quieta = new AbortController();
  const vigilar = () => setTimeout(() => quieta.abort(new Error("La descarga se quedó quieta")), quietaMs);
  let reloj = vigilar();
  try {
    let bajado = statSync(parte, { throwIfNoEntry: false })?.size ?? 0;
    const corte = signal ? AbortSignal.any([signal, quieta.signal]) : quieta.signal;
    const r = await fetch(url, { signal: corte, redirect: "follow", ...(bajado ? { headers: { range: `bytes=${bajado}-` } } : {}) });
    if (!r.ok || !r.body) {
      const mensaje = `No se pudo bajar ${path.basename(destino)} (${r.status}). Si es un modelo que pide aceptar términos en Hugging Face, ábrelo en el editor de ComfyUI.`;
      throw r.status >= 500 || r.status === 429 || r.status === 408 ? new Error(mensaje) : new BajadaImposible(mensaje);
    }
    // Un servidor que no sabe seguir (200 en vez de 206) manda todo de nuevo.
    if (r.status !== 206) bajado = 0;
    const resto = Number(r.headers.get("content-length") ?? 0);
    const total = resto ? bajado + resto : 0;
    // Antes de llenar el disco (UX-36, DSC-05): con el tamaño a la vista, si no cabe (con la reserva y, en
    // WSL, mirando lo libre en C:) se dice y no se baja nada.
    if (resto > 0) {
      try {
        await exigirEspacio(path.dirname(destino), resto, `bajar ${path.basename(destino)}`);
      } catch (e) {
        await r.body.cancel().catch(() => {});
        throw new BajadaImposible(e instanceof Error ? e.message : String(e));
      }
    }
    let ultimo = bajado;
    const flujo = Readable.fromWeb(r.body as import("node:stream/web").ReadableStream<Uint8Array>);
    const salida = createWriteStream(parte, { flags: bajado ? "a" : "w" });
    flujo.on("data", (d: Buffer) => {
      clearTimeout(reloj);
      reloj = vigilar();
      bajado += d.length;
      if (bajado - ultimo > 50 * 1024 ** 2) {
        ultimo = bajado;
        alAvanzar(bajado, total);
      }
    });
    await pipeline(flujo, salida, { signal: corte });
    if (total && bajado < total) throw new Error(`La descarga de ${path.basename(destino)} se cortó`);
  } finally {
    clearTimeout(reloj);
  }
}

/** Pasos del muestreo en la salida de ComfyUI (barras de tqdm: « 12/20 [00:10<…»). */
export function pasoDeLinea(l: string): { paso: number; pasos: number } | null {
  const m = l.match(/\|\s*(\d+)\/(\d+)\s*\[/);
  return m ? { paso: Number(m[1]), pasos: Number(m[2]) } : null;
}

/** Explica un rechazo de `/prompt` en palabras simples. */
export function explicarRechazo(cuerpo: unknown): string {
  const c = cuerpo as { error?: { message?: string; type?: string }; node_errors?: Record<string, { errors?: { message?: string; details?: string }[]; class_type?: string }> };
  const tipos = Object.values(c.node_errors ?? {});
  const errores = tipos.flatMap((n) => n.errors ?? []);
  const falta = errores.find((e) => /not found|does not exist|invalid/i.test(`${e.message} ${e.details}`)) ?? errores[0];
  if (/missing_node_type|not found/i.test(c.error?.type ?? "") || /does not exist/i.test(c.error?.message ?? "")) {
    return "Esta receta usa piezas que no vienen con ComfyUI y no se pudieron cargar. Prueba con otra parecida.";
  }
  if (falta) return `ComfyUI no aceptó el workflow: ${falta.message}${falta.details ? ` (${falta.details})` : ""}.`;
  return `ComfyUI no aceptó el workflow: ${c.error?.message ?? JSON.stringify(cuerpo).slice(0, 300)}`;
}

export interface ContextoWorkflow extends Contexto {
  signal?: AbortSignal;
  avanzar?: (a: AvanceWorkflow) => void;
}

type HistorialComfy = Record<string, { status?: { status_str?: string; messages?: [string, { exception_message?: string }][] } }>;

/** Mensaje de error de una entrada del historial de ComfyUI, o null si no falló. */
export function errorDeHistorial(e: HistorialComfy[string] | undefined): string | null {
  if (e?.status?.status_str !== "error") return null;
  const ex = e.status.messages?.find((m) => m[0] === "execution_error")?.[1]?.exception_message ?? "error";
  return /out of memory|OutOfMemory/i.test(ex) ? "La tarjeta de video se quedó sin memoria con este workflow." : `ComfyUI falló: ${ex.trim().split("\n").at(-1)}`;
}

/** ¿La entrada del historial ya terminó (con éxito o con salidas)? */
export function historialTerminado(e: HistorialComfy[string] | undefined): boolean {
  return !!e && (e.status?.status_str === "success" || !!(e as { outputs?: unknown }).outputs);
}

/** Etapa y avance que corresponden a una línea del registro de ComfyUI, o null si no cambia nada. */
export function avanceDeRegistro(l: string, ultimo: string): { etapa: string; avance: number } | null {
  const p = pasoDeLinea(l);
  if (p) {
    const e = `Generando: paso ${p.paso} de ${p.pasos}`;
    return e !== ultimo ? { etapa: e, avance: 0.4 + 0.55 * (p.paso / Math.max(1, p.pasos)) } : null;
  }
  if (/Requested to load|loaded completely|Loading/.test(l) && ultimo !== "Cargando el modelo") return { etapa: "Cargando el modelo", avance: 0.38 };
  return null;
}

export type Avanzar = (etapa: string, avance: number) => void;

async function prepararNodos(ctx: ContextoWorkflow, wf: Workflow, avanzar: Avanzar): Promise<void> {
  const nodos = await infoNodos(wf.complementos);
  const sinPermiso = nodos.filter((n) => !n.permitido);
  if (sinPermiso.length) throw new Error(`Falta tu permiso para instalar el código de la comunidad que usa este workflow (${sinPermiso.map((n) => n.fijado?.nombre ?? n.id).join(", ")}).`);
  for (const [k, n] of nodos.filter((x) => !x.instalado).entries()) {
    avanzar(`Instalando código de la comunidad: ${n.fijado!.nombre} (${k + 1})`, 0.01);
    await instalarNodo(n.id, { log: ctx.log, signal: ctx.signal });
  }
}

/** Baja los modelos que falten. `tamano`: lo que pesan todos juntos, para no empezar algo que no va a caber. */
export async function bajarModelosFaltantes(ctx: ContextoWorkflow, declarados: ModeloWorkflow[], tamano: number, avanzar: Avanzar): Promise<void> {
  const modelos = estadoModelos(declarados);
  const faltan = modelos.filter((m) => !m.listo);
  // Antes de la primera bajada, lo que pesa toda la receta (DSC-05): no empezar algo que no va a caber.
  const yaBajados = modelos.filter((m) => m.listo).reduce((s, m) => s + (statSync(m.ruta, { throwIfNoEntry: false })?.size ?? 0), 0);
  const porBajar = bytesPorBajar(tamano, faltan.length, yaBajados);
  if (porBajar > 0) await exigirEspacio(path.dirname(faltan[0]!.ruta), porBajar, "bajar los modelos de esta receta");
  for (const [k, m] of faltan.entries()) {
    ctx.log(`Bajando ${m.nombre} (${m.carpeta})`);
    await bajarModelo(m.url, m.ruta, (b, t) => avanzar(`Bajando modelos (${k + 1} de ${faltan.length}): ${(b / 1024 ** 3).toFixed(1)}${t ? ` de ${(t / 1024 ** 3).toFixed(1)}` : ""} GB`, 0.02 + 0.3 * ((k + (t ? b / t : 0)) / faltan.length)), ctx.signal);
  }
}

/** Archivos de la persona → ComfyUI/input/ (con un prefijo de la corrida) y ejemplos de la receta. */
async function copiarEntradas(id: string, dir: string, wf: Workflow, pedido: PedidoWorkflow, delCatalogo: Record<string, string>, avanzar: Avanzar) {
  const archivos = [];
  for (const a of pedido.archivos) {
    const origen = path.join(dir, "entradas", a.nombre);
    if (!existsSync(origen)) throw new Error(`No encuentro tu archivo ${a.nombre}`);
    const nombre = `geeper-${id}-${a.nombre}`;
    await fs.mkdir(path.join(COMFYUI_DIR, "input"), { recursive: true });
    await fs.copyFile(origen, path.join(COMFYUI_DIR, "input", nombre));
    archivos.push({ nodo: a.nodo, nombre });
  }
  // Sin archivo propio, la receta usa su ejemplo: ComfyUI lo busca en su carpeta input/.
  for (const e of wf.entradas) {
    if (!e.archivo || pedido.archivos.some((a) => String(a.nodo) === String(e.nodo))) continue;
    const destino = path.join(COMFYUI_DIR, "input", e.archivo);
    const ejemplo = delCatalogo[e.archivo];
    if (existsSync(destino) || !ejemplo) continue;
    avanzar("Preparando el ejemplo de la receta", 0.32);
    await fs.mkdir(path.dirname(destino), { recursive: true });
    await fs.copyFile(await resolverArchivo(COMFYUI_DIR, ejemplo), destino);
  }
  return archivos;
}

/** Espera en `/history` a que ComfyUI termine el prompt y devuelve su entrada. */
async function esperarHistorial(ctx: ContextoWorkflow, srv: Awaited<ReturnType<typeof arrancarComfyui>>, promptId: string): Promise<unknown> {
  let historial: unknown = null;
  while (!historial) {
    if (ctx.signal?.aborted) throw new Error("Cancelado");
    exigirComfyuiVivo(srv.hijo);
    await new Promise((ok) => setTimeout(ok, 2000));
    // Si se cerró, la conexión falla antes de saberse: la vuelta siguiente dice por qué.
    const h = (await fetch(`${srv.url}/history/${promptId}`).then((r) => r.json()).catch(() => ({}))) as HistorialComfy;
    const e = h[promptId];
    const fallo = errorDeHistorial(e);
    if (fallo) throw new Error(fallo);
    if (historialTerminado(e)) historial = e;
  }
  return historial;
}

/** Copia lo que salió de ComfyUI a la carpeta de la corrida. */
async function copiarSalidas(dir: string, historial: unknown) {
  const salidas = [];
  for (const s of salidasDeHistorial(historial)) {
    const origen = path.join(COMFYUI_DIR, s.carpeta, s.subcarpeta, s.archivo);
    if (!existsSync(origen)) continue;
    const nombre = path.basename(s.archivo);
    await fs.copyFile(origen, path.join(dir, nombre));
    salidas.push({ archivo: nombre, tipo: tipoDeArchivo(nombre) });
  }
  if (!salidas.length) throw new Error("El workflow terminó pero no dejó ningún archivo.");
  return salidas;
}

/**
 * Arranca ComfyUI en su turno de la tarjeta, le manda el pedido (en el formato de su API), espera a que termine y
 * lo apaga. Devuelve la entrada del historial, con los archivos que dejó.
 */
export async function ejecutarEnComfyui(
  ctx: ContextoWorkflow,
  op: { id: string; nombre: string; nodos?: string[]; pedido: (url: string) => Promise<Record<string, unknown>> },
  avanzar: Avanzar,
): Promise<unknown> {
  avanzar("Arrancando ComfyUI (pausa la IA de MPT mientras trabaja)", 0.33);
  let ultimo = "";
  // Sin gpu-solo (Windows, macOS, la app), el turno de la tarjeta lo da el candado de gpu.ts (GPU-08).
  const candado = existsSync(GPU_SOLO_BIN)
    ? null
    : await tomarGpu(`comfyui ${op.nombre}`, {
        esperar: true,
        signal: ctx.signal,
        alEsperar: (quien) => avanzar(`Esperando la tarjeta (la tiene: ${quien.slice(0, 80)})`, 0.33),
      });
  const srv = await arrancarComfyui({
    puerto: PUERTO_TRABAJOS,
    signal: ctx.signal,
    nodos: op.nodos,
    log: (l) => {
      ctx.log(l);
      const a = avanceDeRegistro(l, ultimo);
      if (a) avanzar((ultimo = a.etapa), a.avance);
    },
  }).catch((e: unknown) => {
    candado?.liberar();
    throw e;
  });
  const cancelar = () => void srv.detener();
  ctx.signal?.addEventListener("abort", cancelar, { once: true });
  try {
    avanzar("Preparando el workflow", 0.36);
    const api = await op.pedido(srv.url);
    const r = await fetch(`${srv.url}/prompt`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt: api, client_id: `geeper-${op.id}` }) });
    const cuerpo = (await r.json().catch(() => ({}))) as { prompt_id?: string };
    if (!r.ok || !cuerpo.prompt_id) {
      ctx.log(`ComfyUI rechazó el pedido: ${JSON.stringify(cuerpo).slice(0, 2000)}`);
      throw new Error(explicarRechazo(cuerpo));
    }
    ctx.log(`ComfyUI aceptó el workflow (prompt ${cuerpo.prompt_id})`);
    return await esperarHistorial(ctx, srv, cuerpo.prompt_id);
  } finally {
    ctx.signal?.removeEventListener("abort", cancelar);
    await srv.detener();
    candado?.liberar();
  }
}

/** Corre un workflow y devuelve la corrida con sus resultados. */
export async function correrWorkflow(ctx: ContextoWorkflow, id: string, pedido: PedidoWorkflow): Promise<Corrida> {
  let t0 = Date.now();
  const { workflows, archivos: delCatalogo } = await leerCatalogo();
  const wf = workflows.find((x) => x.id === pedido.workflow);
  if (!wf) throw new Error("Ese workflow no está en esta versión de ComfyUI.");
  const motivo = bloqueo(wf);
  if (motivo) throw new Error(motivo);
  const dir = dirCorrida(id);
  const base = (await leerCorrida(id)) ?? { id, workflow: wf.id, titulo: wf.titulo, creada: new Date().toISOString(), estado: "preparada" as const, salidas: [] };
  const avanzar: Avanzar = (etapa, avance) => ctx.avanzar?.({ etapa, avance });
  try {
    const grafo = await leerWorkflowJson(wf.id);
    // 0. Nodos extra (sólo los que la persona permitió, en su versión fijada).
    await prepararNodos(ctx, wf, avanzar);
    // 1. Modelos que falten.
    await bajarModelosFaltantes(ctx, modelosDeWorkflow(grafo), wf.tamano, avanzar);
    // 2. Archivos de la persona → ComfyUI/input/.
    const archivos = await copiarEntradas(id, dir, wf, pedido, delCatalogo, avanzar);
    const permitidos = new Set(textosDeWorkflow(grafo).map((t) => `${t.nodo}/${t.indice}`));
    const textos = pedido.textos.filter((t) => permitidos.has(`${t.nodo}/${t.indice}`));
    const final = aplicarCambios(grafo, { textos, archivos });
    // 3. ComfyUI, conversión y ejecución.
    const historial = await ejecutarEnComfyui(ctx, {
      id, nombre: wf.id, nodos: argsNodos(wf.complementos),
      pedido: async (url) => {
        t0 = Date.now(); // «Tardó»: sin la descarga ni la espera de la tarjeta
        return conSemillasNuevas(await aFormatoApi(url, final));
      },
    }, avanzar);
    // 4. Resultados.
    avanzar("Guardando lo que salió", 0.97);
    const salidas = await copiarSalidas(dir, historial);
    const c = corridaHecha(base, salidas, Math.round((Date.now() - t0) / 1000));
    await escribirCorrida(c);
    return c;
  } catch (e) {
    await escribirCorrida({ ...base, estado: "fallida", error: (e instanceof Error ? e.message : String(e)).slice(0, 1000) }).catch(() => {});
    throw e;
  }
}
