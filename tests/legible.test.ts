/** Contraste de la letra en los dos modos y Enter al componer: reglas de Astryx (Meta, MIT). Ver docs/DECISIONES.md. */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contraste, leerColor } from "@/lib/colores-marca";
import { componiendo } from "@/lib/teclado";

const raiz = path.join(import.meta.dirname, "..");
const leer = (f: string) => readFileSync(path.join(raiz, f), "utf8");
const variables = (css: string) => Object.fromEntries([...css.matchAll(/--color-([\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
const oscuro: Record<string, string> = { ...variables(leer("node_modules/tailwindcss/theme.css")), ...variables(leer("src/app/globals.css")) };
// Sólo los bloques de todo el modo claro: otros devuelven el blanco dentro de un visor o de un botón.
const claro: Record<string, string> = {
  ...oscuro, ...variables([...leer("src/app/tema-claro.css").matchAll(/^html\[data-tema="claro"\] \{([^}]*)\}/gm)].map((m) => m[1]).join("")),
};

function rgb(modo: Record<string, string>, nombre: string): { r: number; g: number; b: number } {
  const v = modo[nombre]!;
  const otra = /^var\(--color-([\w-]+)\)$/.exec(v);
  if (otra) return rgb(modo, otra[1]!);
  const m = /^oklch\(([\d.]+)% ([\d.]+) ([\d.]+|none)\)$/.exec(v);
  if (!m) return leerColor(v)!;
  const L = Number(m[1]) / 100, h = ((Number(m[3]) || 0) * Math.PI) / 180, a = Number(m[2]) * Math.cos(h), b = Number(m[2]) * Math.sin(h);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, n = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const gama = (x: number) => { const c = Math.min(1, Math.max(0, x)); return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055); };
  return {
    r: gama(4.0767416621 * l - 3.3077115913 * n + 0.2309699292 * s), g: gama(-1.2684380046 * l + 2.6097574011 * n - 0.3413193965 * s),
    b: gama(-0.0041960863 * l - 0.7034186147 * n + 1.707614701 * s),
  };
}

const archivos = ["src/app", "src/components"].flatMap((d) => readdirSync(path.join(raiz, d), { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith(".tsx")).map((f) => path.posix.join(d, f.replaceAll("\\", "/"))));

/** Letra que va sobre su propio fondo (una nota de papel, un círculo de color) o una flecha de adorno: no se lee sobre la página. */
const APARTE = new Set(["black", "amber-900", "slate-900", "slate-600", "slate-500"]);
const usados = [...new Set(archivos.flatMap((f) => [...leer(f).matchAll(/(?<![\w:-])text-([a-z]+(?:-\d+)?)(?![\w/-])/g)].map((m) => m[1]!)))]
  .filter((c) => oscuro[c] && !APARTE.has(c));

it("ningún texto mide menos de 11 px (regla de Impeccable, Apache-2.0)", () => {
  expect(archivos.filter((f) => /(?<![\w-])text-\[(?:\d|10)(?:\.\d+)?px\]/.test(leer(f)))).toEqual([]);
});

describe("la letra se lee sobre la página y sobre una tarjeta (4,5:1)", () => {
  it.each([["oscuro", oscuro], ["claro", claro]] as const)("modo %s", (nombre, modo) => {
    expect(usados.length).toBeGreaterThan(10);
    expect(rgb(modo, "fondo").r > 128).toBe(nombre === "claro");
    const malos = usados.flatMap((c) => ["fondo", "panel"].flatMap((f) => {
      // En claro, `.text-acento` se pinta con el azul de los enlaces (tema-claro.css).
      const n = contraste(rgb(modo, nombre === "claro" && c === "acento" ? "enlace" : c), rgb(modo, f));
      return n < 4.5 ? [`text-${c} sobre ${f}: ${n.toFixed(2)}`] : [];
    }));
    expect(malos).toEqual([]);
  });
});

it("la letra blanca se lee sobre el azul de los botones, también al pasar por encima", () => {
  for (const c of ["boton", "boton-encima"]) expect(contraste({ r: 255, g: 255, b: 255 }, rgb(oscuro, c)), c).toBeGreaterThanOrEqual(4.5);
  expect(archivos.filter((f) => /bg-(?:acento|\[#0a84ff\]|\[var\(--color-acento\)\])(?![\w/-])[^"`]*text-white/.test(leer(f)))).toEqual([]);
});

it("en claro, el texto gris y los enlaces se leen también sobre lo gris y lo elegido (buscador, pestañas, etiquetas)", () => {
  for (const fondo of ["#e6e6e9", "#e1e1e4", "#dddddd", "#d2d2d7", "#d2e3f8"]) expect(contraste(rgb(claro, "tenue"), leerColor(fondo)!), `tenue sobre ${fondo}`).toBeGreaterThanOrEqual(4.5);
  for (const fondo of ["#d9ebff", "#cfe1f8"]) expect(contraste(rgb(claro, "enlace"), leerColor(fondo)!), `enlace sobre ${fondo}`).toBeGreaterThanOrEqual(4.5);
});

it("Enter no manda ni elige mientras se compone una letra", () => {
  expect(componiendo({ nativeEvent: { isComposing: true } })).toBe(true);
  expect(componiendo({ nativeEvent: { isComposing: false, keyCode: 229 } })).toBe(true);
  expect(componiendo({ nativeEvent: { isComposing: false, keyCode: 13 } })).toBe(false);
  // Bien también: pide Ctrl o ⌘, o es algo que se toca y responde igual a la barra espaciadora.
  const sin = archivos.flatMap((f) => {
    const t = leer(f);
    return [...t.matchAll(/\.key\s*[!=]==\s*"Enter"/g)]
      .filter((m) => !/componiendo\(|ctrlKey|key === " "/.test(t.slice(Math.max(0, m.index - 600), m.index + 160)))
      .map((m) => `${f}:${t.slice(0, m.index).split("\n").length}`);
  });
  expect(sin).toEqual([]);
});
