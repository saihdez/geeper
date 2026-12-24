/** Revisa los archivos que Next declara necesarios y todo lo que se sirve como web estática. */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";

function archivos(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name));
}

function comprobar(nombre, rutas) {
  if (!rutas.size) throw new Error(`Sin archivos en ${nombre}`);
  let bytes = 0;
  for (const archivo of rutas) {
    if (/^(?:\.env(?:\..*)?|redes\.json|.*\.(?:db|sqlite)(?:-(?:wal|shm))?|id_rsa|id_ed25519)$/i.test(basename(archivo))) {
      throw new Error(`Archivo privado en ${nombre} · ${basename(archivo)}`);
    }
    bytes += statSync(archivo).size;
  }
  console.log(`${nombre} · ${rutas.size} archivos únicos · ${(bytes / 1e6).toFixed(1)} MB sin comprimir`);
}

const trazas = archivos(".next/server").filter((ruta) => ruta.endsWith(".nft.json"));
const dependencias = new Set();
for (const ruta of trazas) {
  for (const rel of JSON.parse(readFileSync(ruta, "utf8")).files) {
    const archivo = resolve(dirname(ruta), rel);
    if (existsSync(archivo) && statSync(archivo).isFile()) dependencias.add(archivo);
  }
}
comprobar("Dependencias del servidor", dependencias);
for (const ruta of [".next/BUILD_ID", ".next-web/index.html", ".next-web/sw.js"]) {
  if (!statSync(ruta).size) throw new Error(`Archivo de compilación vacío · ${ruta}`);
}
comprobar("Web", new Set(archivos(".next-web")));
