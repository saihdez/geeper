/** La interfaz de Geeper sin lo que delata a una pantalla hecha por IA (unslop, CC BY 4.0; docs/DECISIONES.md). */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const EMOJI = /[\u{1F300}-\u{1FAFF}\u2728\u2B50\u26A1]/u;
const REGLAS: [string, RegExp][] = [
  ["emoji: usa un icono de iconos-secciones.tsx", EMOJI],
  ["letras con degradado", /(?<![\w-])bg-clip-text(?![\w-])/],
  ["brillo de neón", /(?<![\w-])(?:drop-)?shadow-\[0_0_(?!0)\d+px_(?!0)/],
  ["degradado morado", /(?<![\w-])(?:from|to)-(?:purple|violet|fuchsia|indigo)-[3-9]00/],
];
const raiz = path.join(import.meta.dirname, "..");
const leer = (carpeta: string, ext: RegExp) => readdirSync(path.join(raiz, carpeta), { recursive: true, encoding: "utf8" })
  .filter((f) => ext.test(f)).map((f) => ({ f, texto: readFileSync(path.join(raiz, carpeta, f), "utf8") }));

it("las pantallas usan iconos y colores propios", () => {
  const archivos = ["src/app", "src/components"].flatMap((c) => leer(c, /\.tsx$/));
  expect(archivos.length).toBeGreaterThan(100);
  expect(archivos.flatMap(({ f, texto }) => {
    const limpio = texto.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    return REGLAS.filter(([, r]) => r.test(limpio)).map(([n]) => `${f}: ${n}`);
  })).toEqual([]);
});

it("los textos de pantalla no llevan emojis de adorno", () => {
  // Es un ejemplo de lo que la persona puede escribir en su perfil de una red.
  const PERMITIDO = /Reserva aquí 👇|Book here 👇/g;
  expect(leer("mensajes", /\.json$/).flatMap(({ f, texto }) =>
    texto.replace(PERMITIDO, "").split("\n").flatMap((l, i) => (EMOJI.test(l) ? [`${f}:${i + 1}`] : [])))).toEqual([]);
});
