/**
 * A qué versión apunta cada nombre corto de Claude (fable, opus, sonnet, haiku). Claude Code trae esa lista
 * adentro, así que uno sin actualizar sigue usando la anterior aunque ya haya salido otra. ShadyAI revisa cada
 * 6 horas los modelos de Anthropic (scripts/shady/catalogo.ts); con lo que vio, Geeper le dice cuál es la más nueva.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { leerEstadoCatalogo, masNuevosClaude, nombreClaude } from "./shady/catalogo-modelos";

const ruta = () => process.env.GEEPER_CATALOGO_MODELOS ?? (process.env.VITEST ? null : path.join(os.homedir(), ".local", "share", "shady", "catalogo-modelos.json"));
let leido: { clave: string; ultimos: Record<string, string> } | null = null;

/** { opus: "claude-opus-5-6", … }; vacío si todavía no se revisó. */
export function ultimosClaude(): Record<string, string> {
  const r = ruta();
  if (!r) return {};
  try {
    const clave = `${r}:${fs.statSync(r).mtimeMs}`;
    if (leido?.clave !== clave) {
      const e = leerEstadoCatalogo(JSON.parse(fs.readFileSync(r, "utf8")));
      leido = { clave, ultimos: Object.fromEntries(masNuevosClaude(Object.keys(e?.fuentes.claude?.vistos ?? {}))) };
    }
    return leido.ultimos;
  } catch {
    return {};
  }
}

/** Las variables con las que Claude Code usa esas versiones; lo que la persona haya fijado manda. */
export function versionesClaude(env: Record<string, string | undefined> = process.env): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [familia, id] of Object.entries(ultimosClaude())) {
    const variable = `ANTHROPIC_DEFAULT_${familia.toUpperCase()}_MODEL`;
    if (/^(fable|opus|sonnet|haiku)$/.test(familia) && !env[variable]) out[variable] = id;
  }
  return out;
}

/** «opus» → «Claude Opus 5.6» (o el nombre de siempre si no se sabe la versión). */
export const nombreConVersion = (alias: string, nombre: string) => (ultimosClaude()[alias] ? nombreClaude(ultimosClaude()[alias]!) : nombre);
