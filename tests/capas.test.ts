import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const RAIZ = process.cwd();
const LIB = path.join(RAIZ, "src", "lib");

/** Código del repo que importa un archivo. No cuentan los paquetes de npm ni los datos (.json). */
function importadas(archivo: string): string[] {
  const texto = fs.readFileSync(archivo, "utf8");
  return [...texto.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\(\s*)["']((?:@\/|\.\.?\/)[^"']+)["']/g)].map((m) => m[1]!).filter((ruta) => !ruta.endsWith(".json")).map((ruta) =>
    ruta.startsWith("@/") ? path.join(RAIZ, "src", ruta.slice(2)) : path.resolve(path.dirname(archivo), ruta));
}

it("src/lib es la base: no depende de src/servicios, la interfaz ni nada de fuera", () => {
  const archivos = fs.readdirSync(LIB, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f)).map((f) => path.join(LIB, f));
  expect(archivos.length).toBeGreaterThan(100);
  const generado = path.join(RAIZ, "src", "generated");
  const fuera = archivos.flatMap((a) => importadas(a)
    .filter((r) => ![LIB, generado].some((d) => r.startsWith(d + path.sep)))
    .map((r) => `${path.relative(RAIZ, a)} → ${path.relative(RAIZ, r)}`));
  expect(fuera).toEqual([]);
});
