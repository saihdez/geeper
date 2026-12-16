/**
 * Los complementos que ShadyAI puede usar al cambiar un repo: las skills instaladas para Claude Code y
 * Codex, y los conectores (servidores MCP) de cada uno. Sólo nombres, descripción y estado: nunca los
 * comandos ni la configuración, que pueden llevar claves.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { correr } from "../proceso";

export interface Skill { nombre: string; descripcion: string; de: string[] }
export interface Conector { nombre: string; conectado: boolean | null; de: string }
export interface Complementos { skills: Skill[]; conectores: Conector[] }

/** Nombre y descripción del encabezado de un SKILL.md (pura). */
export function leerEncabezado(texto: string): { nombre: string; descripcion: string } | null {
  const m = texto.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return null;
  const campo = (k: string) => {
    const linea = m[1]!.match(new RegExp(`^${k}:\\s*(.*)$`, "m"))?.[1]?.trim() ?? "";
    return linea.replace(/^["']|["']$/g, "");
  };
  const nombre = campo("name");
  return nombre ? { nombre, descripcion: campo("description") } : null;
}

/** Las líneas de `claude mcp list`, sin el comando de cada servidor (pura). */
export function conectoresDeClaude(salida: string): Conector[] {
  const lista: Conector[] = [];
  for (const linea of salida.split("\n")) {
    const m = linea.match(/^(.+?):\s.*\s-\s+(✔|✓|✗|✘|!|⚠)?\s*(.*)$/);
    if (!m) continue;
    const estado = m[3]!.toLowerCase();
    lista.push({ nombre: m[1]!.replace(/^claude\.ai\s+/, "").trim(), conectado: /connected/.test(estado) && !/not|fail|needs/.test(estado) ? true : /fail|not|needs|error/.test(estado) ? false : null, de: "Claude Code" });
  }
  return lista;
}

function skillsEn(dir: string, de: string, todas: Map<string, Skill>) {
  let nombres: string[] = [];
  try { nombres = fs.readdirSync(dir); } catch { return; }
  for (const n of nombres) {
    let texto = "";
    try { texto = fs.readFileSync(path.join(dir, n, "SKILL.md"), "utf8").slice(0, 8000); } catch { continue; }
    const e = leerEncabezado(texto);
    if (!e) continue;
    const previa = todas.get(e.nombre);
    if (previa) { if (!previa.de.includes(de)) previa.de.push(de); } else todas.set(e.nombre, { ...e, de: [de] });
  }
}

const CACHE_MS = 5 * 60_000;
const almacen = globalThis as typeof globalThis & { __geeperComplementos?: { cuando: number; datos: Promise<Complementos> } };

export function complementos(): Promise<Complementos> {
  const c = almacen.__geeperComplementos;
  if (c && Date.now() - c.cuando < CACHE_MS) return c.datos;
  const datos = (async (): Promise<Complementos> => {
    const casa = os.homedir();
    const todas = new Map<string, Skill>();
    skillsEn(path.join(casa, ".claude", "skills"), "Claude Code", todas);
    skillsEn(path.join(casa, ".agents", "skills"), "Codex", todas);
    skillsEn(path.join(casa, ".codex", "skills"), "Codex", todas);
    const conectores: Conector[] = [];
    if (!process.env.VITEST && process.env.GEEPER_CLAUDE !== "0") {
      const r = await correr(process.env.GEEPER_CLAUDE || "claude", ["mcp", "list"], { permitirFallo: true, timeout: 90_000, signal: null }).catch(() => null);
      if (r) conectores.push(...conectoresDeClaude(r.stdout));
    }
    try {
      const toml = fs.readFileSync(path.join(casa, ".codex", "config.toml"), "utf8");
      for (const m of toml.matchAll(/^\[mcp_servers\.("?)([^\]"]+)\1\]/gm)) conectores.push({ nombre: m[2]!, conectado: null, de: "Codex" });
    } catch { /* sin Codex */ }
    return { skills: [...todas.values()].sort((a, b) => a.nombre.localeCompare(b.nombre)), conectores };
  })();
  almacen.__geeperComplementos = { cuando: Date.now(), datos };
  return datos;
}
