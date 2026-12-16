/**
 * «Limpiar» en Plugins de ShadyAI: quita las skills que se repiten moviéndolas a un respaldo (nunca borra) y
 * las anota en ~/.claude/skills-quitadas.txt, que leen skills-matt y skills-emil para no volver a enlazarlas
 * (ni copiarlas a Windows). «Deshacer» devuelve la última limpieza a su lugar.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { leerEncabezado } from "./complementos";

/** Las carpetas de skills del usuario, relativas a su casa. Las de plugins no se tocan. */
const CARPETAS = [".claude/skills", ".agents/skills", ".codex/skills"];
const NOMBRE_VALIDO = /^[a-z0-9][a-z0-9-]*$/;

export const rutaQuitadas = (casa = os.homedir()) => path.join(casa, ".claude", "skills-quitadas.txt");
const raizRespaldos = (casa: string) => path.join(casa, ".claude", "respaldos", "skills-quitadas");

interface Movida { nombre: string; desde: string; a: string }
interface Manifiesto { fecha: string; nombres: string[]; movidas: Movida[] }
export interface ResultadoLimpieza { quitadas: string[]; noEstaban: string[] }

export function leerQuitadas(casa = os.homedir()): string[] {
  try {
    return fs.readFileSync(rutaQuitadas(casa), "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  } catch { return []; }
}

function escribirQuitadas(casa: string, nombres: string[]) {
  const unicas = [...new Set(nombres)].sort();
  fs.mkdirSync(path.dirname(rutaQuitadas(casa)), { recursive: true });
  fs.writeFileSync(rutaQuitadas(casa), `# Skills quitadas desde Geeper (Plugins → Se repiten). skills-matt y skills-emil no las vuelven a poner.\n${unicas.join("\n")}\n`);
}

/** Dónde está cada skill pedida en las carpetas del usuario (puede estar en varias). */
function ubicar(casa: string, nombres: Set<string>): Movida[] {
  const halladas: Movida[] = [];
  for (const rel of CARPETAS) {
    const dir = path.join(casa, rel);
    let entradas: string[] = [];
    try { entradas = fs.readdirSync(dir); } catch { continue; }
    for (const e of entradas) {
      let texto = "";
      try { texto = fs.readFileSync(path.join(dir, e, "SKILL.md"), "utf8").slice(0, 8000); } catch { continue; }
      const nombre = leerEncabezado(texto)?.nombre;
      if (nombre && nombres.has(nombre)) halladas.push({ nombre, desde: path.join(dir, e), a: path.join(rel.replace(/[/.]+/g, "_").replace(/^_/, ""), e) });
    }
  }
  return halladas;
}

export function limpiarSkills(pedidas: string[], casa = os.homedir(), ahora = new Date()): ResultadoLimpieza {
  const nombres = new Set(pedidas.filter((n) => NOMBRE_VALIDO.test(n)));
  if (nombres.size === 0) return { quitadas: [], noEstaban: [] };
  const movidas = ubicar(casa, nombres);
  const sello = ahora.toISOString().replace(/[:.]/g, "-");
  const destino = path.join(raizRespaldos(casa), sello);
  const hechas: Movida[] = [];
  for (const m of movidas) {
    const a = path.join(destino, m.a);
    fs.mkdirSync(path.dirname(a), { recursive: true });
    fs.renameSync(m.desde, a);
    hechas.push({ ...m, a });
  }
  const quitadas = [...nombres].filter((n) => hechas.some((h) => h.nombre === n));
  if (hechas.length > 0) {
    const manifiesto: Manifiesto = { fecha: ahora.toISOString(), nombres: quitadas, movidas: hechas };
    fs.writeFileSync(path.join(destino, "limpieza.json"), JSON.stringify(manifiesto, null, 2));
  }
  // Se anotan todas (también las que no estaban en disco): así la sincronización diaria no las trae.
  escribirQuitadas(casa, [...leerQuitadas(casa), ...nombres]);
  return { quitadas, noEstaban: [...nombres].filter((n) => !quitadas.includes(n)) };
}

/** La última limpieza que todavía se puede deshacer, o null. */
export function ultimaLimpieza(casa = os.homedir()): { carpeta: string; manifiesto: Manifiesto } | null {
  let carpetas: string[] = [];
  try { carpetas = fs.readdirSync(raizRespaldos(casa)).sort().reverse(); } catch { return null; }
  for (const c of carpetas) {
    const carpeta = path.join(raizRespaldos(casa), c);
    try { return { carpeta, manifiesto: JSON.parse(fs.readFileSync(path.join(carpeta, "limpieza.json"), "utf8")) as Manifiesto }; } catch { /* sigue */ }
  }
  return null;
}

/** Devuelve la última limpieza: cada skill a su carpeta y fuera de la lista de quitadas. */
export function deshacerLimpieza(casa = os.homedir()): { devueltas: string[] } {
  const u = ultimaLimpieza(casa);
  if (!u) return { devueltas: [] };
  const pendientes: Movida[] = [];
  for (const m of u.manifiesto.movidas) {
    if (fs.existsSync(m.desde) || !fs.existsSync(m.a)) { pendientes.push(m); continue; }
    fs.mkdirSync(path.dirname(m.desde), { recursive: true });
    fs.renameSync(m.a, m.desde);
  }
  const devueltas = u.manifiesto.nombres.filter((n) => !pendientes.some((p) => p.nombre === n));
  escribirQuitadas(casa, leerQuitadas(casa).filter((n) => !devueltas.includes(n)));
  if (pendientes.length === 0) fs.rmSync(u.carpeta, { recursive: true, force: true });
  else fs.writeFileSync(path.join(u.carpeta, "limpieza.json"), JSON.stringify({ ...u.manifiesto, movidas: pendientes }, null, 2));
  return { devueltas };
}

/** Los datos de Plugins con la última limpieza, para ofrecer «Deshacer». */
export function conLimpieza<T extends object>(datos: T, casa = os.homedir()) {
  const u = ultimaLimpieza(casa);
  return { ...datos, limpieza: u ? { fecha: u.manifiesto.fecha, nombres: u.manifiesto.nombres } : null };
}
