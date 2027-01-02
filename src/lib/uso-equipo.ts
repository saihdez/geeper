/**
 * Cuánto está usando el equipo ahora: procesador, memoria, disco y tarjeta de video, y cuánto de eso es de
 * Geeper (DECISIONES.md, «Monitor del equipo»). Sólo lee: no cierra programas ni pide permisos de administrador.
 *
 * Cada sistema lo cuenta distinto:
 * - Linux y WSL: /proc. En WSL son los números de Linux (lo que Windows le presta), no los de Windows.
 * - macOS: `ps`, `vm_stat` (os.freemem() no cuenta la memoria que el sistema recupera) e `ioreg` para la tarjeta.
 * - Windows: PowerShell con Win32_Process.
 *
 * NVIDIA: con un trabajo en la tarjeta no se llama a `nvidia-smi` (en WSL hizo fallar trabajos, ver doctor.ts).
 * Se lee la última línea del CSV que ya escribe el worker (worker/telemetria.ts).
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { espacioLibre } from "./espacio";
import type { MedidaDisco } from "./espacio-texto";
import { esWsl, ESCRITORIO, SISTEMA, type Sistema } from "./plataforma";
import { correr } from "./proceso";
import { dirDatos, GPU_LOCK_FILE } from "./rutas";

export interface Proceso {
  pid: number;
  padre: number;
  /** Nombre del programa, sin carpeta. */
  nombre: string;
  /** Memoria en bytes. */
  memoria: number;
  /** Segundos de procesador gastados desde que empezó. */
  segundos: number;
}

export interface Tarjeta {
  /** ok: medida ahora · ocupada: la usa un trabajo y aún no hay medidas · sin-medir: este equipo no lo dice. */
  estado: "ok" | "ocupada" | "sin-medir";
  nombre: string | null;
  /** 0 a 1. */
  uso: number | null;
  memoriaUsada: number | null;
  memoriaTotal: number | null;
  temperatura: number | null;
}

export type TipoPrograma = "video" | "dibujo" | "tresD" | "oido" | "escribir" | "ia" | "paginas" | "geeper" | "otros";
export interface ProgramaGeeper { tipo: TipoPrograma; cpu: number; memoria: number }

export interface UsoEquipo {
  sistema: Sistema;
  wsl: boolean;
  cpu: { uso: number; nucleos: number };
  memoria: { usada: number; total: number };
  disco: MedidaDisco | null;
  tarjeta: Tarjeta;
  /** null si no se pudo leer la lista de programas. */
  geeper: { cpu: number; memoria: number; programas: ProgramaGeeper[] } | null;
}

/** El trabajo que ocupa la tarjeta: su id y su registro (relativo a la carpeta de datos). */
export interface TrabajoEnTarjeta { id: string; log: string | null }

export interface Contexto {
  enTarjeta: TrabajoEnTarjeta | null;
  /** Último identificador del worker («equipo:pid:fecha», ver nuevoWorkerId en cola.ts). */
  workerId: string | null;
}

const SIN_TARJETA: Tarjeta = { estado: "sin-medir", nombre: null, uso: null, memoriaUsada: null, memoriaTotal: null, temperatura: null };
const entre01 = (n: number) => Math.min(1, Math.max(0, n));
const numeroO = (t: string | undefined): number | null => {
  const n = t === undefined || !t.trim() ? NaN : Number(t.trim());
  return Number.isFinite(n) ? n : null;
};

// ── Lectores de cada sistema (funciones puras) ─────────────────────────────────────────────────────

/** «6:42.56», «1:02:03» o «2-01:02:03» de `ps` → segundos. */
export function segundosDePs(t: string): number {
  const [dias, resto] = t.includes("-") ? (t.split("-") as [string, string]) : ["0", t];
  return Number(dias) * 86_400 + resto.split(":").reduce((s, p) => s * 60 + Number(p), 0);
}

/** Salida de `ps -axo pid=,ppid=,rss=,time=,comm=` (macOS). */
export function leerPs(salida: string): Proceso[] {
  return salida.split("\n").flatMap((l) => {
    const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+([\d:.-]+)\s+(.+?)\s*$/.exec(l);
    if (!m) return [];
    return [{ pid: Number(m[1]), padre: Number(m[2]), memoria: Number(m[3]) * 1024, segundos: segundosDePs(m[4]!), nombre: m[5]!.split("/").pop()! }];
  });
}

/** /proc/<pid>/stat: el nombre va entre paréntesis y puede traer espacios y paréntesis. Los tiempos van en centésimas. */
export function leerStat(stat: string): Omit<Proceso, "memoria"> | null {
  const abre = stat.indexOf("(");
  const cierra = stat.lastIndexOf(")");
  if (abre < 0 || cierra < abre) return null;
  const c = stat.slice(cierra + 2).split(" ");
  const p = { pid: Number(stat.slice(0, abre)), nombre: stat.slice(abre + 1, cierra), padre: Number(c[1]), segundos: (Number(c[11]) + Number(c[12])) / 100 };
  return [p.pid, p.padre, p.segundos].every(Number.isFinite) ? p : null;
}

/** «pid,padre,bytes,centenas de nanosegundos,nombre» por línea (Windows). */
export function leerWindows(salida: string): Proceso[] {
  return salida.split(/\r?\n/).flatMap((l) => {
    const m = /^(\d+),(\d+),(\d+),(\d+),(.+)$/.exec(l.trim());
    return m ? [{ pid: Number(m[1]), padre: Number(m[2]), memoria: Number(m[3]), segundos: Number(m[4]) / 1e7, nombre: m[5]! }] : [];
  });
}

/** Memoria usada según `vm_stat`, como la cuenta el Monitor de Actividad: apps + fija + comprimida. */
export function leerVmStat(salida: string): number | null {
  const pagina = Number(/page size of (\d+) bytes/.exec(salida)?.[1]);
  const de = (n: string) => Number(new RegExp(`^${n}:\\s+(\\d+)`, "m").exec(salida)?.[1]);
  const usada = (de("Anonymous pages") - de("Pages purgeable") + de("Pages wired down") + de("Pages occupied by compressor")) * pagina;
  return Number.isFinite(usada) ? usada : null;
}

/** Uso de la tarjeta de un Mac según `ioreg` (comparte la memoria del equipo: no tiene una propia). */
export function leerIoreg(salida: string): Tarjeta {
  const uso = numeroO(/"Device Utilization %"=(\d+)/.exec(salida)?.[1]);
  if (uso === null) return SIN_TARJETA;
  return { ...SIN_TARJETA, estado: "ok", nombre: /"model" = "([^"]+)"/.exec(salida)?.[1] ?? null, uso: entre01(uso / 100) };
}

/** «nombre, uso %, MiB usados, MiB totales, °C» de `nvidia-smi` (la primera tarjeta). */
export function leerNvidia(salida: string): Tarjeta {
  const [nombre, uso, usada, total, temp] = (salida.trim().split(/\r?\n/)[0] ?? "").split(",").map((x) => x.trim());
  const u = numeroO(uso);
  const mu = numeroO(usada);
  const mt = numeroO(total);
  if (u === null && mu === null) return SIN_TARJETA;
  return { estado: "ok", nombre: nombre || null, uso: u === null ? null : entre01(u / 100), memoriaUsada: mu === null ? null : mu * 2 ** 20, memoriaTotal: mt === null ? null : mt * 2 ** 20, temperatura: numeroO(temp) };
}

/** Una medida del worker más vieja que esto ya no dice cómo está la tarjeta. */
const MEDIDA_VIEJA_MS = 20_000;

/** Última línea entera del CSV del worker («tiempo,temp_c,potencia_w,vram_mib,uso_pct,carga1»), si es reciente. */
export function leerTelemetria(csv: string, ahora: number): Pick<Tarjeta, "uso" | "memoriaUsada" | "temperatura"> | null {
  // Lo que va después del último salto puede estar a medio escribir.
  const ultima = csv.slice(0, csv.lastIndexOf("\n") + 1).trim().split("\n").pop() ?? "";
  const [cuando, temp, , vram, uso] = ultima.split(",");
  const t = Date.parse(cuando ?? "");
  const v = numeroO(vram);
  if (!Number.isFinite(t) || ahora - t > MEDIDA_VIEJA_MS || v === null) return null;
  const u = numeroO(uso);
  return { uso: u === null ? null : entre01(u / 100), memoriaUsada: v * 2 ** 20, temperatura: numeroO(temp) };
}

// ── Qué parte es de Geeper ────────────────────────────────────────────────────────────────────────

/** Los programas que cuelgan de `raices`, ellas incluidas. */
export function familia(procesos: Proceso[], raices: number[]): Proceso[] {
  const hijos = new Map<number, Proceso[]>();
  for (const p of procesos) hijos.set(p.padre, [...(hijos.get(p.padre) ?? []), p]);
  const vistos = new Map<number, Proceso>();
  const cola = procesos.filter((p) => raices.includes(p.pid));
  for (let p = cola.pop(); p; p = cola.pop()) {
    if (vistos.has(p.pid)) continue;
    vistos.set(p.pid, p);
    cola.push(...(hijos.get(p.pid) ?? []));
  }
  return [...vistos.values()];
}

/** El pid del worker, si es de este equipo y ese número sigue siendo de un programa como él (los pid se reciclan). */
export function pidDelWorker(workerId: string | null, procesos: Proceso[], equipo = os.hostname()): number | null {
  if (!workerId?.startsWith(`${equipo}:`)) return null;
  const pid = Number(workerId.slice(equipo.length + 1).split(":")[0]);
  return procesos.some((p) => p.pid === pid && /node|geeper|electron/i.test(p.nombre)) ? pid : null;
}

const TIPOS: [RegExp, TipoPrograma][] = [
  [/^ff(mpeg|probe)/i, "video"],
  [/chrom|headless/i, "dibujo"],
  [/blender/i, "tresD"],
  [/whisper/i, "oido"],
  [/llama|ollama|lm.?studio/i, "escribir"],
  [/^python/i, "ia"],
  [/obscura/i, "paginas"],
  [/node|next|geeper|electron|tsx|esbuild/i, "geeper"],
];

/** Para qué usa Geeper un programa; cómo se dice está en «ajustes.usoEquipo.programas.<tipo>». */
export const tipoPrograma = (n: string): TipoPrograma => TIPOS.find(([r]) => r.test(n))?.[1] ?? "otros";

/** Cuánto usó Geeper entre dos lecturas separadas `s` segundos, junto por tipo de programa (los que más usan, primero). */
export function usoDeGeeper(antes: Proceso[], ahora: Proceso[], raices: number[], s: number, nucleos: number): NonNullable<UsoEquipo["geeper"]> {
  const previos = new Map(antes.map((p) => [p.pid, p]));
  const grupos = new Map<TipoPrograma, ProgramaGeeper>();
  for (const p of familia(ahora, raices)) {
    const previo = previos.get(p.pid);
    // Uno que acaba de empezar gastó todo su tiempo entre las dos lecturas.
    const gasto = Math.max(0, p.segundos - (previo?.nombre === p.nombre ? previo.segundos : 0));
    const tipo = tipoPrograma(p.nombre);
    const g = grupos.get(tipo) ?? { tipo, cpu: 0, memoria: 0 };
    grupos.set(tipo, { tipo, cpu: entre01(g.cpu + gasto / (s * nucleos)), memoria: g.memoria + p.memoria });
  }
  const programas = [...grupos.values()].sort((a, b) => b.cpu - a.cpu || b.memoria - a.memoria);
  return { cpu: entre01(programas.reduce((t, p) => t + p.cpu, 0)), memoria: programas.reduce((t, p) => t + p.memoria, 0), programas };
}

/** Parte del procesador ocupada entre dos lecturas de `os.cpus()`. */
export function usoCpu(antes: os.CpuInfo[], ahora: os.CpuInfo[]): number {
  const sumar = (cs: os.CpuInfo[]) => cs.reduce((a, c) => ({ libre: a.libre + c.times.idle, todo: a.todo + Object.values(c.times).reduce((x, y) => x + y, 0) }), { libre: 0, todo: 0 });
  const a = sumar(antes);
  const b = sumar(ahora);
  const todo = b.todo - a.todo;
  return todo > 0 ? entre01(1 - (b.libre - a.libre) / todo) : 0;
}

// ── Medir de verdad ───────────────────────────────────────────────────────────────────────────────

async function salidaDe(cmd: string, args: string[], timeout = 10_000): Promise<string | null> {
  try {
    const r = await correr(cmd, args, { permitirFallo: true, timeout, signal: null });
    return r.codigo === 0 ? r.stdout : null;
  } catch {
    return null; // no está instalado
  }
}

const CONSULTA_WINDOWS =
  "Get-CimInstance -Query 'SELECT ProcessId,ParentProcessId,WorkingSetSize,KernelModeTime,UserModeTime,Name FROM Win32_Process' | " +
  "ForEach-Object { '{0},{1},{2},{3},{4}' -f $_.ProcessId,$_.ParentProcessId,$_.WorkingSetSize,([uint64]$_.KernelModeTime+[uint64]$_.UserModeTime),$_.Name }";

async function procesosLinux(): Promise<Proceso[]> {
  const pids = (await fs.readdir("/proc")).filter((d) => /^\d+$/.test(d));
  const todos = await Promise.all(pids.map(async (pid) => {
    try {
      const [stat, estado] = await Promise.all([fs.readFile(`/proc/${pid}/stat`, "utf8"), fs.readFile(`/proc/${pid}/status`, "utf8")]);
      const p = leerStat(stat);
      return p && { ...p, memoria: Number(/^VmRSS:\s+(\d+)/m.exec(estado)?.[1] ?? 0) * 1024 };
    } catch {
      return null; // terminó mientras se leía
    }
  }));
  return todos.filter((p) => p !== null);
}

/** Todos los programas abiertos; null si el sistema no los deja ver. */
export async function listarProcesos(): Promise<Proceso[] | null> {
  let lista: Proceso[];
  if (SISTEMA === "linux") lista = await procesosLinux().catch(() => []);
  else if (SISTEMA === "mac") lista = leerPs((await salidaDe("ps", ["-axo", "pid=,ppid=,rss=,time=,comm="])) ?? "");
  else lista = leerWindows((await salidaDe("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", CONSULTA_WINDOWS], 20_000)) ?? "");
  return lista.length ? lista : null;
}

async function memoriaUsada(): Promise<number> {
  const vm = SISTEMA === "mac" ? leerVmStat((await salidaDe("vm_stat", [])) ?? "") : null;
  return Math.min(os.totalmem(), vm ?? os.totalmem() - os.freemem());
}

/** Lo último que dijo `nvidia-smi`: se repite a lo más cada 10 s, y si no hay NVIDIA, cada 5 min. */
let nvidia: { cuando: number; tarjeta: Tarjeta } | null = null;
const NVIDIA_MS = 10_000;
const SIN_NVIDIA_MS = 300_000;

async function colaDeArchivo(ruta: string, bytes = 1024): Promise<string> {
  const fh = await fs.open(ruta, "r");
  try {
    const { size } = await fh.stat();
    const { buffer, bytesRead } = await fh.read(Buffer.alloc(bytes), 0, bytes, Math.max(0, size - bytes));
    return buffer.toString("utf8", 0, bytesRead);
  } finally {
    await fh.close();
  }
}

/** La tarjeta con `ocupada`: sin tocarla, con lo que dejó escrito el worker. */
export async function tarjetaOcupada(t: TrabajoEnTarjeta | null, conocida: Tarjeta | null, ahora = Date.now()): Promise<Tarjeta> {
  const base: Tarjeta = { ...SIN_TARJETA, estado: "ocupada", nombre: conocida?.nombre ?? null, memoriaTotal: conocida?.memoriaTotal ?? null };
  if (!t?.log) return base;
  const csv = await colaDeArchivo(path.join(dirDatos(), path.dirname(t.log), `${t.id}-telemetria.csv`)).catch(() => "");
  const m = leerTelemetria(csv, ahora);
  return m ? { ...base, ...m, estado: "ok" } : base;
}

async function medirTarjeta(enTarjeta: TrabajoEnTarjeta | null): Promise<Tarjeta> {
  if (SISTEMA === "mac") return leerIoreg((await salidaDe("ioreg", ["-r", "-d", "1", "-w", "0", "-c", "IOAccelerator"])) ?? "");
  // El candado también lo toman trabajos de fuera de Geeper (otras herramientas del estudio).
  const dueno = await fs.readFile(`${GPU_LOCK_FILE}.owner`, "utf8").catch(() => "");
  if (enTarjeta || dueno.trim()) return tarjetaOcupada(enTarjeta, nvidia?.tarjeta ?? null);
  const vale = nvidia && Date.now() - nvidia.cuando < (nvidia.tarjeta.estado === "ok" ? NVIDIA_MS : SIN_NVIDIA_MS);
  if (!vale) {
    const s = await salidaDe("nvidia-smi", ["--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu", "--format=csv,noheader,nounits"]);
    nvidia = { cuando: Date.now(), tarjeta: leerNvidia(s ?? "") };
  }
  return nvidia!.tarjeta;
}

interface Lectura { cuando: number; cpus: os.CpuInfo[]; procesos: Proceso[] | null }
let anterior: Lectura | null = null;
/** Con una lectura más vieja que esto, el promedio ya no dice «ahora»: se toman dos seguidas. */
const LECTURA_VIEJA_MS = 30_000;
const ENTRE_LECTURAS_MS = 700;

async function leer(): Promise<Lectura> {
  const procesos = await listarProcesos();
  return { cuando: Date.now(), cpus: os.cpus(), procesos };
}

/** Mide el equipo. Usa la lectura anterior para saber cuánto se gastó desde entonces. */
export async function medirUso(c: Contexto): Promise<UsoEquipo> {
  let antes = anterior;
  if (!antes || Date.now() - antes.cuando > LECTURA_VIEJA_MS) {
    antes = await leer();
    await new Promise((ok) => setTimeout(ok, ENTRE_LECTURAS_MS));
  }
  const [ahora, usada, disco, tarjeta] = await Promise.all([leer(), memoriaUsada(), espacioLibre(dirDatos()).catch(() => null), medirTarjeta(c.enTarjeta)]);
  anterior = ahora;
  const nucleos = Math.max(1, ahora.cpus.length);
  let geeper: UsoEquipo["geeper"] = null;
  if (ahora.procesos && antes.procesos) {
    // En la app de escritorio, la ventana (Electron) es la madre de la web y del worker.
    const raices = [process.pid, pidDelWorker(c.workerId, ahora.procesos), ESCRITORIO ? process.ppid : null].filter((p): p is number => !!p && p > 1);
    geeper = usoDeGeeper(antes.procesos, ahora.procesos, raices, Math.max(0.1, (ahora.cuando - antes.cuando) / 1000), nucleos);
  }
  return { sistema: SISTEMA, wsl: esWsl(), cpu: { uso: usoCpu(antes.cpus, ahora.cpus), nucleos }, memoria: { usada, total: os.totalmem() }, disco, tarjeta, geeper };
}
