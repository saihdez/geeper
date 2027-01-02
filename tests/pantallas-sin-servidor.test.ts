/** Ninguna pantalla trae código del servidor (`node:fs`…): con uno solo, la página no abre, y los tipos no lo ven. */
import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const SRC = path.join(process.cwd(), "src");
const todos = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? todos(p) : /\.tsx?$/.test(e.name) ? [p] : [];
});
const archivo = (desde: string, ruta: string) => {
  const base = ruta.startsWith("@/") ? path.join(SRC, ruta.slice(2)) : ruta.startsWith(".") ? path.resolve(path.dirname(desde), ruta) : null;
  return base && [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")].find((p) => fs.existsSync(p));
};

it("las pantallas no llegan a ningún módulo de Node", () => {
  const origen = new Map<string, string | null>(todos(SRC).filter((f) => /^\s*["']use client["']/m.test(fs.readFileSync(f, "utf8"))).map((f) => [f, null]));
  expect(origen.size).toBeGreaterThan(100);
  const malos: string[] = [];
  for (const f of origen.keys()) { // el Map crece mientras se recorre
    const texto = fs.readFileSync(f, "utf8");
    if (/^\s*["']use server["']/.test(texto)) continue;
    for (const [, ruta] of texto.matchAll(/^\s*(?:import|export)\s+(?!type\b)(?:[^;"']*?from\s+)?["']([^"']+)["']/gm)) {
      if (ruta!.startsWith("node:")) {
        const cadena = [ruta!];
        for (let x: string | null = f; x; x = origen.get(x) ?? null) cadena.unshift(path.relative(SRC, x));
        malos.push(cadena.join(" → "));
      }
      const sigue = archivo(f, ruta!);
      if (sigue && !origen.has(sigue)) origen.set(sigue, f);
    }
  }
  expect(malos).toEqual([]);
});
