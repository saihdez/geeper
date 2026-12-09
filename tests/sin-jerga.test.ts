/**
 * T7 del plan de renovación: ningún texto de pantalla con jerga técnica fuera de «Modo avanzado».
 * Hasta la fase F5 sólo AVISA (cuenta y muestra los primeros); con GEEPER_JERGA=fallar (o al cambiar
 * MODO a "fallar") rompe. Heurística: cadenas de varias palabras y texto de JSX; ignora importaciones y comentarios.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { jergaEn } from "@/lib/jerga";

const MODO: "avisar" | "fallar" = process.env.GEEPER_JERGA === "fallar" ? "fallar" : "avisar";

function archivos(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "api" ? [] : archivos(p);
    return /\.tsx$/.test(e.name) ? [p] : [];
  });
}

/** Textos visibles probables de un archivo .tsx: cadenas con espacios y texto entre etiquetas. */
export function textosVisibles(fuente: string): string[] {
  const sinComentarios = fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const sinImports = sinComentarios.replace(/^\s*(import|export \* from|export \{[^}]*\} from).*$/gm, "");
  const salida: string[] = [];
  for (const m of sinImports.matchAll(/"([^"\n]{4,})"|`([^`]{4,})`|'([^'\n]{4,})'/g)) {
    const t = m[1] ?? m[2] ?? m[3] ?? "";
    if (/\s/.test(t) && /\p{L}{3,}/u.test(t)) salida.push(t);
  }
  for (const m of sinImports.matchAll(/>([^<>{}\n][^<>{}]*)</g)) if (m[1] && /\p{L}{3,}/u.test(m[1])) salida.push(m[1]);
  return salida;
}

describe("sin jerga a la vista (T7)", () => {
  it(`recorre src/components y src/app (${MODO})`, () => {
    const hallazgos: string[] = [];
    for (const raiz of ["src/components", "src/app"]) {
      for (const f of archivos(path.join(process.cwd(), raiz))) {
        for (const t of textosVisibles(fs.readFileSync(f, "utf8"))) {
          const j = jergaEn(t);
          if (j.length) hallazgos.push(`${path.relative(process.cwd(), f)}: ${j.join(", ")} → ${t.trim().slice(0, 70)}`);
        }
      }
    }
    if (hallazgos.length) console.warn(`[sin-jerga] ${hallazgos.length} textos con jerga (modo ${MODO}). Primeros:\n${hallazgos.slice(0, 10).join("\n")}`);
    if (MODO === "fallar") expect(hallazgos).toEqual([]);
    else expect(Array.isArray(hallazgos)).toBe(true);
  });
});
