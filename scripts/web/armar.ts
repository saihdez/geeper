/**
 * Arma Geeper en la web (docs/WEB.md) en .next-web/: la interfaz como sitio estático, lista para Vercel (vercel.json).
 *
 *   pnpm web:armar            (GEEPER_WEB_BASE=/otra para publicarla bajo una ruta)
 *
 * Pasos: next build con GEEPER_WEB=1 → service worker con la lista de archivos (para usarla sin internet) →
 * manifiesto (instalarla como app) → 404.html que lleva las direcciones profundas a la app → .nojekyll.
 */
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { armarServiceWorker, dinamicasDe, manifiesto, pagina404 } from "./piezas";

const REPO = path.resolve(__dirname, "..", "..");
const SALIDA = path.join(REPO, ".next-web");
const BASE = process.env.GEEPER_WEB_BASE ?? "";

function archivos(dir: string, rel = ""): string[] {
  return fs.readdirSync(path.join(dir, rel), { withFileTypes: true }).flatMap((e) => {
    const r = path.posix.join(rel, e.name);
    return e.isDirectory() ? archivos(dir, r) : [`/${r}`];
  });
}

function main() {
  fs.rmSync(SALIDA, { recursive: true, force: true });
  execFileSync("pnpm", ["exec", "next", "build"], { cwd: REPO, stdio: "inherit", env: { ...process.env, GEEPER_WEB: "1", GEEPER_WEB_BASE: BASE, NEXT_TELEMETRY_DISABLED: "1" } });

  // Lo que va además de la exportación de Next.
  fs.copyFileSync(path.join(REPO, "escritorio", "recursos-build", "icon.png"), path.join(SALIDA, "icono.png"));
  fs.copyFileSync(path.join(REPO, "escritorio", "recursos-build", "icon.svg"), path.join(SALIDA, "icono.svg"));
  fs.writeFileSync(path.join(SALIDA, "manifest.webmanifest"), JSON.stringify(manifiesto(BASE), null, 2));
  fs.writeFileSync(path.join(SALIDA, "404.html"), pagina404(BASE));
  fs.writeFileSync(path.join(SALIDA, ".nojekyll"), "");

  // La caché del service worker: todo menos él mismo. La versión cambia sólo si cambia algún archivo.
  const lista = archivos(SALIDA).filter((a) => a !== "/sw.js" && a !== "/.nojekyll").sort();
  const huella = crypto.createHash("sha256");
  for (const a of lista) huella.update(a).update(fs.readFileSync(path.join(SALIDA, a)));
  const version = huella.digest("hex").slice(0, 12);
  const plantilla = fs.readFileSync(path.join(REPO, "web", "sw.js"), "utf8");
  fs.writeFileSync(path.join(SALIDA, "sw.js"), armarServiceWorker(plantilla, { base: BASE, version, archivos: lista, dinamicas: dinamicasDe(lista) }));

  const mb = lista.reduce((t, a) => t + fs.statSync(path.join(SALIDA, a)).size, 0) / 1e6;
  console.log(`Geeper web ${version}: ${lista.length} archivos (${mb.toFixed(1)} MB) en ${SALIDA}, para publicar en ${BASE}/`);
}

main();
