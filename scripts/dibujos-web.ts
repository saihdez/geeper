/**
 * `pnpm dibujos:web`: un archivo por dibujo en `public/dibujos/`, para que cada web lleve sólo el suyo y
 * funcione sin internet ni empaquetador. Se corre al subir la versión de @lucasmarkes/hairline.
 */
import fs from "node:fs";
import path from "node:path";
import { buildSync } from "esbuild";
import { DIBUJOS } from "../src/lib/webs/dibujos";

const raiz = path.resolve(import.meta.dirname, "..");
const paquete = path.join(raiz, "node_modules", "@lucasmarkes", "hairline");
const { version } = JSON.parse(fs.readFileSync(path.join(paquete, "package.json"), "utf8")) as { version: string };
const salida = path.join(raiz, "public", "dibujos");

fs.rmSync(salida, { recursive: true, force: true });
fs.mkdirSync(salida, { recursive: true });
fs.copyFileSync(path.join(paquete, "LICENSE"), path.join(salida, "LICENSE.txt"));
for (const id of DIBUJOS) {
  buildSync({
    // Con el dedo no hay cursor que lo despierte: se mueve solo, salvo que la web sea sin movimiento.
    stdin: {
      contents: `import { ${id} } from "@lucasmarkes/hairline";
const play = matchMedia("(hover: none)").matches && document.documentElement.classList.contains("mueve");
document.querySelectorAll('[data-dibujo="${id}"]').forEach((e) => ${id}(e, { play }));`,
      resolveDir: raiz,
    },
    bundle: true, minify: true, format: "iife", target: "es2020", legalComments: "none",
    banner: { js: `/*! Hairline ${version} (${id}), MIT, Copyright (c) 2026 Lucas Marques */` },
    outfile: path.join(salida, `${id}.js`),
  });
}
console.log(`${DIBUJOS.length} dibujos de Hairline ${version} en public/dibujos`);
