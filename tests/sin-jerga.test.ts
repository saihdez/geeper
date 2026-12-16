/**
 * T7 del plan de renovación: ningún texto de pantalla con jerga técnica fuera de «Modo avanzado».
 * Heurística: cadenas de varias palabras y texto de JSX; ignora importaciones, comentarios y lo que parece
 * código. Los archivos de EXCEPCIONES son pantallas o bloques que sólo se ven en avanzado, o nombres
 * que la persona tiene que reconocer tal cual en otro sitio; cada uno dice por qué.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { jergaEn } from "@/lib/jerga";

const EXCEPCIONES: Record<string, string> = {
  "cuentas.tsx": "la VPN vive en «Ajustes de conexión» y sólo sube si está frenando una publicación",
  "workflows.tsx": "pantalla del grupo Avanzado: instalar y abrir el editor de ComfyUI",
  "enlace-workflows.tsx": "lleva a «Workflows» del menú: la persona tiene que reconocer el nombre",
  "sistema.tsx": "pantalla del grupo Avanzado: qué programas instalar",
  "motor.tsx": "el detalle técnico sólo se pinta en Modo avanzado",
  "editar-en-blender.tsx": "sólo se pinta en Modo avanzado",
  "invitacion-formularios.tsx": "nombres tal cual salen en la consola de Google",
};

function archivos(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "api" ? [] : archivos(p);
    return /\.tsx$/.test(e.name) && !(e.name in EXCEPCIONES) ? [p] : [];
  });
}

const parececodigo = (t: string) => /=>|;|\?\?|&&|\|\||\("|^\s*[),}\]]/.test(t.replace(/\$\{[^}]*\}/g, ""));
/** Lo que va dentro de ${…} es código, no texto de pantalla. */
const sinHuecos = (t: string) => t.replace(/\$\{[^}]*\}/g, "");

/** Textos visibles probables de un archivo .tsx: cadenas con espacios y texto entre etiquetas. */
export function textosVisibles(fuente: string): string[] {
  const sinComentarios = fuente.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const sinImports = sinComentarios.replace(/^\s*(import|export \* from|export \{[^}]*\} from).*$/gm, "");
  const salida: string[] = [];
  for (const m of sinImports.matchAll(/"([^"\n]{4,})"|`([^`]{4,})`|'([^'\n]{4,})'/g)) {
    const t = m[1] ?? m[2] ?? m[3] ?? "";
    if (/\s/.test(t) && /\p{L}{3,}/u.test(t) && !parececodigo(t)) salida.push(sinHuecos(t));
  }
  for (const m of sinImports.matchAll(/>([^<>{}\n][^<>{}]*)</g)) if (m[1] && /\p{L}{3,}/u.test(m[1]) && !parececodigo(m[1])) salida.push(sinHuecos(m[1]));
  return salida;
}

describe("sin jerga a la vista (T7)", () => {
  it("recorre src/components y src/app", () => {
    const hallazgos: string[] = [];
    for (const raiz of ["src/components", "src/app"]) {
      for (const f of archivos(path.join(process.cwd(), raiz))) {
        for (const t of textosVisibles(fs.readFileSync(f, "utf8"))) {
          const j = jergaEn(t);
          if (j.length) hallazgos.push(`${path.relative(process.cwd(), f)}: ${j.join(", ")} → ${t.trim().slice(0, 70)}`);
        }
      }
    }
    expect(hallazgos).toEqual([]);
  });
});
