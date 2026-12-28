/**
 * Paquetes de skills «en reposo». Claude Code recibe en cada conversación el nombre y la descripción de todas
 * las skills; en reposo sólo recibe el nombre: se siguen usando solas o con «/», y pesan mucho menos. Se guarda en
 * `skillOverrides` de ~/.claude/settings.json; no mueve ni cambia ninguna skill.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { leerSkills, type Skill } from "./complementos";

/** `entrada`: la skill que lleva a las demás del paquete. Conserva su descripción para que se encuentre sola. */
export const PAQUETES = [
  { id: "blender", prefijo: "blender-", entrada: "blender-core" },
  { id: "consola", prefijo: "console-", entrada: "console-reverse" },
  { id: "bolsa", prefijo: "trader-", entrada: "trader-scanner" },
  { id: "negocio", prefijo: "founder-", entrada: "founder-board" },
] as const;
export type IdPaquete = (typeof PAQUETES)[number]["id"];
export const IDS_PAQUETE = PAQUETES.map((p) => p.id);

export interface PaqueteReposo { id: IdPaquete; cuantas: number; tokens: number; reposo: boolean }
export interface Reposo { tokens: number; paquetes: PaqueteReposo[] }

type Ajustes = Record<string, unknown> & { skillOverrides?: Record<string, string>; skillListingMaxDescChars?: number };
const REPOSO = "name-only";
const rutaAjustes = (casa: string) => path.join(casa, ".claude", "settings.json");

/** Un archivo que no se entiende es un error, no uno vacío: escribir encima borraría los ajustes de la persona. */
function leerAjustes(casa: string): Ajustes {
  const ruta = rutaAjustes(casa);
  if (!fs.existsSync(ruta)) return {};
  try {
    const a: unknown = JSON.parse(fs.readFileSync(ruta, "utf8"));
    if (a && typeof a === "object" && !Array.isArray(a)) return a as Ajustes;
  } catch { /* se avisa abajo */ }
  throw new Error("No pude leer los ajustes de Claude Code, así que no cambié nada.");
}

const deClaude = (casa: string) => leerSkills(casa).filter((s) => s.de.includes("Claude Code") && !s.manual);
const delPaquete = (skills: Skill[], p: (typeof PAQUETES)[number]) => skills.filter((s) => s.nombre.startsWith(p.prefijo) && s.nombre !== p.entrada);

/** Lo que pesan las descripciones que hoy van en cada conversación (aproximado: 4 letras por token). */
export function resumenReposo(casa = os.homedir()): Reposo {
  let ajustes: Ajustes = {};
  try { ajustes = leerAjustes(casa); } catch { /* sólo para mostrar: al guardar sí se avisa */ }
  const tope = ajustes.skillListingMaxDescChars ?? Infinity;
  const estado = ajustes.skillOverrides ?? {};
  const peso = (lista: Skill[]) => Math.round(lista.reduce((n, s) => n + Math.min(s.descripcion.length, tope), 0) / 4);
  const skills = deClaude(casa);
  return {
    tokens: peso(skills.filter((s) => (estado[s.nombre] ?? "on") === "on")),
    paquetes: PAQUETES.flatMap((p) => {
      const lista = delPaquete(skills, p);
      return lista.length ? [{ id: p.id, cuantas: lista.length, tokens: peso(lista), reposo: lista.every((s) => (estado[s.nombre] ?? "on") !== "on") }] : [];
    }),
  };
}

/**
 * Una skill nueva de un paquete en reposo entra también en reposo. Se reconoce porque la mayoría de su paquete ya lo está;
 * así, instalar o actualizar un paquete no vuelve a llenar las conversaciones.
 */
export function mantenerReposo(casa = os.homedir()): void {
  const estado = leerAjustes(casa).skillOverrides ?? {};
  const skills = deClaude(casa);
  const incompletos = PAQUETES.filter((p) => {
    const lista = delPaquete(skills, p);
    const despiertas = lista.filter((s) => (estado[s.nombre] ?? "on") === "on").length;
    return despiertas > 0 && despiertas * 2 < lista.length && lista.some((s) => estado[s.nombre] === REPOSO);
  });
  if (incompletos.length) cambiarReposo(incompletos.map((p) => p.id), true, casa);
}

/** Pone o quita el reposo. Lo que la persona haya ajustado a mano («off», «user-invocable-only») se respeta. */
export function cambiarReposo(ids: readonly IdPaquete[], reposo: boolean, casa = os.homedir()): void {
  const ajustes = leerAjustes(casa);
  const estado = { ...ajustes.skillOverrides };
  const skills = deClaude(casa);
  for (const p of PAQUETES.filter((x) => ids.includes(x.id))) {
    for (const { nombre } of delPaquete(skills, p)) {
      if (reposo && (estado[nombre] ?? "on") === "on") estado[nombre] = REPOSO;
      else if (!reposo && estado[nombre] === REPOSO) delete estado[nombre];
    }
  }
  const { skillOverrides: _, ...resto } = ajustes;
  const nuevo = Object.keys(estado).length ? { ...resto, skillOverrides: estado } : resto;
  const ruta = rutaAjustes(casa);
  fs.mkdirSync(path.dirname(ruta), { recursive: true });
  const destino = fs.existsSync(ruta) ? fs.realpathSync(ruta) : ruta;
  const mode = fs.existsSync(destino) ? fs.statSync(destino).mode & 0o777 : 0o600;
  const temporal = `${destino}.geeper-${process.pid}`;
  fs.writeFileSync(temporal, `${JSON.stringify(nuevo, null, 2)}\n`, { mode });
  fs.renameSync(temporal, destino);
}
