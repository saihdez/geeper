/**
 * ¿Siguen sirviendo las skills de los agentes? Sus sincronizadores (`skills-*`, uno por día) anotan los errores en un
 * registro que nadie mira: `nano-coding` estuvo cuatro días rota sin aviso. Sólo lee; sin ellos en el equipo, null.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Chequeo } from "./doctor";

const nombres = (dir: string) => { try { return fs.readdirSync(dir); } catch { return []; } };

/** Los sincronizadores cuya última vuelta terminó con error, sin el «skills-». */
export function sincronizadoresConError(casa = os.homedir()): string[] {
  const cache = path.join(casa, ".cache");
  return nombres(cache).filter((n) => /^skills-[a-z]+$/.test(n) && fs.existsSync(path.join(cache, n, "registro.log")))
    .filter((n) => /^error/m.test(fs.readFileSync(path.join(cache, n, "registro.log"), "utf8").split(/^== .* ==$/m).at(-1)!))
    .map((n) => n.slice("skills-".length));
}

/** Codex y otros agentes ignoran una skill cuyo encabezado no es YAML válido; lo usual es un «: » suelto en la descripción. */
function encabezadoRoto(archivo: string): boolean {
  if (!fs.existsSync(archivo)) return false;
  const encabezado = /^---\r?\n([\s\S]*?)\r?\n---/.exec(fs.readFileSync(archivo, "utf8"))?.[1];
  return !encabezado || !/^name:\s*\S/m.test(encabezado) || !/^description:\s*\S/m.test(encabezado) || /^description:\s+[^"'|>\s].*:\s/m.test(encabezado);
}

export function chequearSkills(casa = os.homedir()): Chequeo | null {
  const cache = path.join(casa, ".cache");
  if (!nombres(cache).some((n) => n.startsWith("skills-") && fs.existsSync(path.join(cache, n, "registro.log")))) return null;
  const conError = sincronizadoresConError(casa);
  // Un enlace cuyo destino ya no existe o un encabezado que no se entiende: el agente no la ve.
  const skills = path.join(casa, ".claude", "skills");
  const rotas = nombres(skills).filter((n) => !fs.existsSync(path.join(skills, n)) || encabezadoRoto(path.join(skills, n, "SKILL.md")));
  const mal = [...new Set([...rotas, ...conError])];
  return {
    nombre: "Skills de los agentes", ok: !mal.length, aviso: mal.length > 0,
    detalle: mal.length ? `Necesitan revisión: ${mal.join(", ")}` : "al día",
    arreglo: mal.length ? "Pulsa «Arreglar todo». Si vuelve a fallar, pídele a ShadyAI, en «Esta PC», que lo arregle." : undefined,
    reparo: conError.length ? "skills" : undefined,
  };
}
