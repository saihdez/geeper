/**
 * ¿Siguen sirviendo las skills de los agentes? Sus sincronizadores (`skills-*`, uno por día) anotan los errores en un
 * registro que nadie mira: `nano-coding` estuvo cuatro días rota sin aviso. Sólo lee; sin ellos en el equipo, null.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Chequeo } from "./doctor";

const nombres = (dir: string) => { try { return fs.readdirSync(dir); } catch { return []; } };

export function chequearSkills(casa = os.homedir()): Chequeo | null {
  const cache = path.join(casa, ".cache");
  const registros = nombres(cache).filter((n) => n.startsWith("skills-") && fs.existsSync(path.join(cache, n, "registro.log")));
  if (!registros.length) return null;
  const conError = registros.filter((n) => {
    const ultima = fs.readFileSync(path.join(cache, n, "registro.log"), "utf8").split(/^== .* ==$/m).at(-1)!;
    return /^error/m.test(ultima);
  }).map((n) => n.slice("skills-".length));
  // Un enlace cuyo destino ya no existe: el agente no la ve.
  const skills = path.join(casa, ".claude", "skills");
  const rotas = nombres(skills).filter((n) => !fs.existsSync(path.join(skills, n)));
  const mal = [...new Set([...rotas, ...conError])];
  return {
    nombre: "Skills de los agentes", ok: !mal.length, aviso: mal.length > 0,
    detalle: mal.length ? `Necesitan revisión: ${mal.join(", ")}` : "al día",
    arreglo: mal.length ? "Se reintenta solo cada día. Si sigue mañana, pídele a ShadyAI, en «Esta PC», que lo arregle." : undefined,
  };
}
