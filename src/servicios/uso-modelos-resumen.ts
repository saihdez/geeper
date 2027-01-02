/** El uso de cada modelo por período, para «Cuentas»: lo anotado (uso-modelos.ts) más las tareas de ShadyAI. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MODELOS_CLAUDE_TEXTO } from "./claude-texto";
import { nombreMagnitude, PREFIJO_MAGNITUDE } from "./magnitude-local";
import { nombreGguf, nombreLms } from "./modelos-ia";
import { MODELOS_NEMOTRON } from "./nemotron";
import { esModeloDeEstaPc, ladoDe } from "./shady/texto";
import { sinLecturasDeCache, type Tokens } from "./shady/tokens";
import { rutaUso, type LineaUso, type LugarModelo } from "./uso-modelos";

export const PERIODOS_USO = ["hoy", "semana", "mes"] as const;
export type PeriodoUso = typeof PERIODOS_USO[number];
export interface UsoModelo { nombre: string; pedidos: number; tokens: number; fallos: number }
export type ResumenUso = Record<PeriodoUso, Record<LugarModelo, UsoModelo[]>>;

const DIA = 86_400_000;

/** El nombre que ve la persona (pura): el mismo modelo se llama igual venga de una charla o de una tarea. */
export function nombreUso(lugar: LugarModelo, id: string): string {
  if (lugar === "claude") return MODELOS_CLAUDE_TEXTO.find((m) => m.valor === id)?.nombre ?? id;
  if (lugar === "chatgpt") return /^(chatgpt:)?auto$/.test(id) ? "ChatGPT" : id.replace(/^chatgpt:/, "");
  if (lugar === "nvidia") {
    if (id === "nemotron-ultra") return MODELOS_NEMOTRON.pensar.nombre;
    if (id === "nemotron-lightning") return MODELOS_NEMOTRON.rapido.nombre;
    const limpio = id.replace(/^nvidia:/, "");
    return Object.values(MODELOS_NEMOTRON).find((m) => m.id === limpio)?.nombre ?? limpio.replace(/^.*\//, "");
  }
  if (id.startsWith("basalt:")) return nombreLms("qwen4-35b");
  if (id.startsWith("lms:")) return nombreLms(id.slice(4));
  if (id.startsWith("gguf:")) return nombreGguf(id.slice(5));
  return id.startsWith(PREFIJO_MAGNITUDE) ? nombreMagnitude(id.slice(PREFIJO_MAGNITUDE.length)) : id.replace(/^ollama:/, "");
}

function lineasDe(archivo: string): LineaUso[] {
  let texto: string;
  try { texto = fs.readFileSync(archivo, "utf8"); } catch { return []; }
  return texto.split("\n").flatMap((l) => {
    // Una línea cortada (se apagó la PC) no borra el resto de la cuenta.
    try { return l ? [JSON.parse(l) as LineaUso] : []; } catch { return []; }
  });
}

/** Cada tarea de ShadyAI cuenta como un pedido, en el momento de su última vuelta. */
function tareasDeShady(dir: string): LineaUso[] {
  let archivos: string[];
  try { archivos = fs.readdirSync(dir).filter((f) => f.endsWith(".json")); } catch { return []; }
  return archivos.flatMap((f): LineaUso[] => {
    try {
      const t = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")) as { modelo?: string; inicio?: string; creada?: string; tokens?: Tokens };
      const cuando = Date.parse(t.inicio ?? t.creada ?? "");
      if (!t.modelo || !t.tokens || !cuando) return [];
      const lado = ladoDe(t.modelo);
      return [{ cuando, lugar: lado !== "libre" ? lado : esModeloDeEstaPc(t.modelo) ? "pc" : "nvidia", modelo: t.modelo, tokens: sinLecturasDeCache(t.tokens) }];
    } catch { return []; }
  });
}

/** Suma por modelo desde una fecha, el más usado primero (pura). */
export function sumarUso(lineas: LineaUso[], desde: number): Record<LugarModelo, UsoModelo[]> {
  const r: Record<LugarModelo, UsoModelo[]> = { claude: [], chatgpt: [], nvidia: [], pc: [] };
  for (const l of lineas) {
    if (l.cuando < desde || !r[l.lugar]) continue;
    const nombre = nombreUso(l.lugar, l.modelo);
    let m = r[l.lugar].find((x) => x.nombre === nombre);
    if (!m) r[l.lugar].push(m = { nombre, pedidos: 0, tokens: 0, fallos: 0 });
    m.pedidos++;
    m.tokens += l.tokens ?? 0;
    if (l.fallo) m.fallos++;
  }
  for (const lista of Object.values(r)) lista.sort((a, b) => b.tokens - a.tokens || b.pedidos - a.pedidos);
  return r;
}

export function resumenUso(ahora = new Date(), dirTareas = path.join(os.homedir(), ".local", "share", "shady", "tareas")): ResumenUso {
  // Treinta días tocan como mucho tres meses (31 ene → 2 mar).
  const meses = [0, 1, 2].map((n) => rutaUso(new Date(ahora.getFullYear(), ahora.getMonth() - n, 1)));
  const lineas = [...meses.flatMap(lineasDe), ...tareasDeShady(dirTareas)];
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate()).getTime();
  return { hoy: sumarUso(lineas, hoy), semana: sumarUso(lineas, ahora.getTime() - 7 * DIA), mes: sumarUso(lineas, ahora.getTime() - 30 * DIA) };
}
