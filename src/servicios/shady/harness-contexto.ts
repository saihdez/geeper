import { opcionesHarness } from "../harness-config";
import { harnessDisponible } from "../deepseek-harness";
import { estadoPacks, dePack } from "./packs-disco";
import { leerSkill } from "./complementos";
import { instalada } from "./packs";

const sugerencias: [RegExp, string][] = [
  [/\b(?:estrategia de marketing|marketing strategy)\b/i, "founder-marketing"],
  [/\b(?:plan de lanzamiento|launch plan)\b/i, "founder-launch"],
  [/\b(?:estrategia de precios|pricing strategy)\b/i, "founder-pricing"],
  [/\b(?:voz de marca|brand voice)\b/i, "brand-voice"],
  [/\b(?:auditor[ií]a seo|seo audit)\b/i, "seo"],
  [/\b(?:calendario de contenidos?|content calendar)\b/i, "content-engine"],
  [/\b(?:revisa(?:r)? (?:este |el )?c[oó]digo|code review)\b/i, "code-review"],
  [/\b(?:diagnostica este error|debug this error)\b/i, "diagnosing-bugs"],
  [/\b(?:desarrollo guiado por pruebas|tdd)\b/i, "tdd"],
  [/\b(?:optimiza(?:r)? (?:las )?animaciones|animation performance)\b/i, "animation-performance"],
];

/** Sólo se añade al modelo local. Una skill explícita siempre tiene prioridad. */
export function contextoLocal(pedido: string, casa?: string): string {
  if (pedido.trimStart().startsWith("/") || !harnessDisponible() || !opcionesHarness().contexto) return "";
  const id = sugerencias.find(([patron]) => patron.test(pedido))?.[1];
  const inventario = /\b(?:mis|tengo|instalad[ao]s|configurad[ao]s|my|installed|configured)\b/i.test(pedido);
  const mcp = inventario && /\b(?:conectores|connectors|mcp)\b/i.test(pedido);
  const skills = inventario && /\bskills?\b/i.test(pedido);
  if (!id && !mcp && !skills) return "";
  try {
    const datos = estadoPacks(casa);
    const lineas = [];
    if (mcp) lineas.push("Conectores MCP configurados, sin verificar la conexión: " + JSON.stringify(datos.conectores.filter(c => c.de.length).map(c => c.nombre)));
    if (skills) lineas.push("Skills instaladas: " + JSON.stringify(datos.skills.filter(instalada).map(s => s.nombre)).slice(0, 5500));
    const elegida = datos.skills.find(s => s.nombre === id && s.elegida && !s.manual);
    if (elegida) {
      const skill = leerSkill(elegida.nombre, casa) ?? dePack(elegida.nombre, casa);
      if (skill) lineas.push(`Guía destacada /${skill.nombre}. Aplica sólo las recomendaciones pertinentes al texto. No ejecutes acciones.\n${skill.instrucciones.slice(0, 4500)}`);
    }
    return lineas.join("\n");
  } catch { return ""; }
}
