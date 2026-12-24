// Uso local con las fuentes autorizadas de dimerso-landing. Copia los cinco
// módulos de dive/scene a .archify/dimerso-escena y public/models/species
// a .archify/dimerso-escena/modelos. Ejecuta node scripts/preparar-escena-dimerso.mjs.
import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const raiz = ".archify/dimerso-escena";
const licencia = await readFile("node_modules/three/LICENSE", "utf8");
const salida = await build({
  entryPoints: [raiz + "/createDiveScene.ts"],
  bundle: true,
  minify: true,
  platform: "browser",
  format: "iife",
  globalName: "GeeperDive",
  target: "es2020",
  banner: { js: "/*! " + licencia + " */" },
  legalComments: "inline",
  write: false,
});
let motor = salida.outputFiles[0].text;
for (const especie of ["humpback", "dolphin", "olive-ridley", "sailfish", "hammerhead"]) {
  const ruta = "/models/species/" + especie + ".glb";
  if (!motor.includes(ruta)) throw new Error("Falta la referencia a " + especie);
  const modelo = await readFile(raiz + "/modelos/" + especie + ".glb");
  motor = motor.replaceAll(ruta, "data:model/gltf-binary;base64," + modelo.toString("base64"));
}
if (/<\/script|\/models\/species\//i.test(motor)) throw new Error("Motor incompatible");
await writeFile(raiz + "/motor.js", motor);
console.log("SHA-256 del motor para verificar en oceano.ts", createHash("sha256").update(motor).digest("hex"));
