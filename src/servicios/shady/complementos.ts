/**
 * Los complementos que ShadyAI puede usar al cambiar un repo: las skills instaladas para Claude Code y
 * Codex, y los conectores (servidores MCP) de cada uno. Sólo nombres, descripción y estado: nunca los
 * comandos ni la configuración, que pueden llevar claves.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { correr } from "@/lib/proceso";
import { categoriaDe, parecidasPresentes, resumenDe, type Categoria, type GrupoParecidas } from "./catalogo";

export interface Skill {
  nombre: string;
  descripcion: string;
  de: string[];
  /** Frase corta en español para alguien que no programa; null si no la hay. */
  resumen: string | null;
  categoria: Categoria;
  /** Sólo corre si se la pide por nombre (`disable-model-invocation: true`, así la publica su autor). */
  manual: boolean;
}
export interface Conector { id: string; nombre: string; conectado: boolean | null; de: string }
export interface Complementos { skills: Skill[]; conectores: Conector[]; parecidas: GrupoParecidas[] }

/** Nombre, descripción y si es manual, del encabezado de un SKILL.md (pura). Entiende `>-` y `|`. */
export function leerEncabezado(texto: string): { nombre: string; descripcion: string; manual: boolean } | null {
  const m = texto.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return null;
  const lineas = m[1]!.split(/\r?\n/);
  const campo = (k: string) => {
    const i = lineas.findIndex((l) => l.startsWith(`${k}:`));
    if (i < 0) return "";
    let valor = lineas[i]!.slice(k.length + 1).trim();
    if (/^[>|][-+]?$/.test(valor)) {
      const siguen: string[] = [];
      for (const l of lineas.slice(i + 1)) { if (l.trim() && !/^\s/.test(l)) break; siguen.push(l.trim()); }
      valor = siguen.filter(Boolean).join(" ");
    }
    return valor.replace(/^["']|["']$/g, "");
  };
  const nombre = campo("name");
  return nombre ? { nombre, descripcion: campo("description"), manual: /^true$/i.test(campo("disable-model-invocation")) } : null;
}

/** Las líneas de `claude mcp list`, sin el comando de cada servidor (pura). */
export function conectoresDeClaude(salida: string): Conector[] {
  const lista: Conector[] = [];
  for (const linea of salida.split("\n")) {
    const m = linea.match(/^(.+?):\s.*\s-\s+(✔|✓|✗|✘|!|⚠)?\s*(.*)$/);
    if (!m) continue;
    const estado = m[3]!.toLowerCase();
    const id = m[1]!.trim();
    const conectado = /^(?:✗|✘|!|⚠)$/.test(m[2] ?? "") || /fail|not|needs|error|disconnected|disabled/.test(estado)
      ? false : /^connected\b/.test(estado.trim()) ? true : null;
    lista.push({ id, nombre: id.replace(/^claude\.ai\s+/, ""), conectado, de: "Claude Code" });
  }
  return lista;
}

/** Dónde está el SKILL.md de cada skill (sólo en el servidor: las rutas no van a la pantalla). */
const archivos = new Map<string, string>();

function agregarSkill(archivo: string, de: string, todas: Map<string, Skill>) {
  let texto = "";
  try { texto = fs.readFileSync(archivo, "utf8").slice(0, 8000); } catch { return; }
  const e = leerEncabezado(texto);
  if (!e) return;
  const previa = todas.get(e.nombre);
  if (previa) { if (!previa.de.includes(de)) previa.de.push(de); previa.manual ||= e.manual; return; }
  todas.set(e.nombre, { ...e, de: [de], resumen: resumenDe(e.nombre), categoria: categoriaDe(e.nombre) });
  archivos.set(e.nombre, archivo);
}

function skillsEn(dir: string, de: string, todas: Map<string, Skill>) {
  let nombres: string[] = [];
  try { nombres = fs.readdirSync(dir); } catch { return; }
  for (const n of nombres) agregarSkill(path.join(dir, n, "SKILL.md"), de, todas);
}

/** Las skills de los plugins activos de Claude Code (las de Matt, Claude Security, brag…). */
function skillsDePlugins(casa: string, todas: Map<string, Skill>) {
  const leer = (f: string) => { try { return JSON.parse(fs.readFileSync(f, "utf8")) as unknown; } catch { return null; } };
  const ajustes = leer(path.join(casa, ".claude", "settings.json")) as { enabledPlugins?: Record<string, boolean> } | null;
  const instalados = leer(path.join(casa, ".claude", "plugins", "installed_plugins.json")) as { plugins?: Record<string, { installPath?: string }[]> } | null;
  for (const [id, versiones] of Object.entries(instalados?.plugins ?? {})) {
    if (ajustes?.enabledPlugins?.[id] !== true) continue;
    const raiz = versiones.at(-1)?.installPath;
    if (!raiz) continue;
    const manifiesto = leer(path.join(raiz, ".claude-plugin", "plugin.json")) as { skills?: unknown } | null;
    const carpetas = Array.isArray(manifiesto?.skills) ? manifiesto.skills.filter((x): x is string => typeof x === "string").map((x) => path.join(raiz, x))
      : (() => { try { return fs.readdirSync(path.join(raiz, "skills")).map((n) => path.join(raiz, "skills", n)); } catch { return [raiz]; } })();
    for (const c of carpetas) agregarSkill(path.join(c, "SKILL.md"), "Claude Code", todas);
  }
}

const CACHE_MS = 5 * 60_000;
const almacen = globalThis as typeof globalThis & {
  __geeperComplementosV4?: { cuando: number; datos: Promise<Complementos> };
  __geeperConectoresPrevios?: Promise<Conector[]>;
};

/** Las skills instaladas, leídas del disco (rápido: no pregunta por los conectores). */
export function leerSkills(casa = os.homedir()): Skill[] {
  const todas = new Map<string, Skill>();
  archivos.clear();
  skillsEn(path.join(casa, ".claude", "skills"), "Claude Code", todas);
  skillsDePlugins(casa, todas);
  skillsEn(path.join(casa, ".agents", "skills"), "Codex", todas);
  skillsEn(path.join(casa, ".codex", "skills"), "Codex", todas);
  return [...todas.values()].sort((a, b) => a.nombre.localeCompare(b.nombre));
}

/** Lo que el autocompletado de «/» necesita de cada skill. */
export interface SkillCorta { nombre: string; resumen: string | null; descripcion: string; manual: boolean }
export function skillsCortas(casa = os.homedir()): SkillCorta[] {
  return leerSkills(casa).map(({ nombre, resumen, descripcion, manual }) => ({ nombre, resumen, descripcion: descripcion.slice(0, 200), manual }));
}

/** Tope de instrucciones de una skill que se le pasan a un modelo de charla. */
export const TOPE_SKILL = 16_000;

/** Las instrucciones de una skill (sin su encabezado) y dónde está, o null si no está instalada. */
export function leerSkill(nombre: string, casa = os.homedir()): { nombre: string; instrucciones: string; archivo: string } | null {
  if (!/^[a-z0-9][\w:-]{0,80}$/i.test(nombre)) return null;
  const corto = nombre.replace(/^[\w-]+:/, "");
  if (!archivos.has(corto)) leerSkills(casa);
  const archivo = archivos.get(corto);
  if (!archivo) return null;
  let texto = "";
  try { texto = fs.readFileSync(archivo, "utf8"); } catch { return null; }
  const instrucciones = texto.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "").trim().slice(0, TOPE_SKILL);
  return { nombre: corto, instrucciones, archivo };
}

export function complementos(actualizar = false): Promise<Complementos> {
  const c = almacen.__geeperComplementosV4;
  if (!actualizar && c && Date.now() - c.cuando < CACHE_MS) return c.datos;
  const datos = (async (): Promise<Complementos> => {
    const casa = os.homedir();
    const skills = leerSkills(casa);
    const conectores: Conector[] = [];
    const previos = !actualizar && almacen.__geeperConectoresPrevios;
    delete almacen.__geeperConectoresPrevios;
    if (previos) conectores.push(...await previos);
    else if (!process.env.VITEST && process.env.GEEPER_CLAUDE !== "0") {
      const r = await correr(process.env.GEEPER_CLAUDE || "claude", ["mcp", "list"], { permitirFallo: true, timeout: 90_000, signal: null }).catch(() => null);
      if (r) conectores.push(...conectoresDeClaude(r.stdout));
    }
    if (!previos) try {
      const toml = fs.readFileSync(path.join(casa, ".codex", "config.toml"), "utf8");
      for (const m of toml.matchAll(/^\[mcp_servers\.("?)([^\]"]+)\1\]/gm)) conectores.push({ id: m[2]!, nombre: m[2]!, conectado: null, de: "Codex" });
    } catch { /* sin Codex */ }
    return { skills, conectores, parecidas: parecidasPresentes(skills.map((x) => x.nombre)) };
  })();
  almacen.__geeperComplementosV4 = { cuando: Date.now(), datos };
  return datos;
}

/** Para volver a leer el disco en el próximo pedido (tras limpiar o deshacer). */
export function olvidarComplementos() {
  const previo = almacen.__geeperComplementosV4?.datos;
  delete almacen.__geeperComplementosV4;
  // Limpiar no cambia los conectores: se reutilizan para no esperar otra vez a `claude mcp list`.
  if (previo) almacen.__geeperConectoresPrevios = previo.then((d) => d.conectores, () => []);
}
