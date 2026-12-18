/**
 * Arma Geeper en la web (docs/WEB.md) en .next-web/: la interfaz como sitio estático, lista para Vercel (vercel.json).
 *
 *   pnpm web:armar            (GEEPER_WEB_BASE=/otra para publicarla bajo una ruta)
 *
 * Pasos: next build con GEEPER_WEB=1 → service worker con la lista de archivos (para usarla sin internet) →
 * manifiesto (instalarla como app) → 404.html que lleva las direcciones profundas a la app → .nojekyll → las
 * páginas legales de sitio/ (privacidad, términos y borrar datos), que piden Google, TikTok y Meta para las apps
 * de Dimerso, en el mismo dominio que el puente de OAuth (docs/PUBLICAR.md §7b).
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

/** sitio/<página>/index.html → .next-web/<página>/index.html, con su hoja de estilo como /legal.css. */
function copiarLegales() {
  const SITIO = path.join(REPO, "sitio");
  fs.copyFileSync(path.join(SITIO, "estilo.css"), path.join(SALIDA, "legal.css"));
  for (const pagina of ["privacidad", "terminos", "borrar-datos"]) {
    if (fs.existsSync(path.join(SALIDA, pagina))) throw new Error(`La app ya tiene /${pagina}: no se pisa con la página legal.`);
    const html = fs.readFileSync(path.join(SITIO, pagina, "index.html"), "utf8")
      .replaceAll('href="/estilo.css"', `href="${BASE}/legal.css"`)
      .replace(/href="\/(privacidad|terminos|borrar-datos)?"/g, (_m, p: string | undefined) => `href="${BASE}/${p ?? ""}"`);
    fs.mkdirSync(path.join(SALIDA, pagina), { recursive: true });
    fs.writeFileSync(path.join(SALIDA, pagina, "index.html"), html);
  }
  // Archivos de verificación de dominio (TikTok, Google): en la raíz y junto a cada página legal, para que sirvan
  // con cualquier propiedad que la consola pida verificar (https://geeper.vercel.app/ o /privacidad/, /terminos/…).
  const VERIFICACION = path.join(SITIO, "verificacion");
  for (const archivo of fs.existsSync(VERIFICACION) ? fs.readdirSync(VERIFICACION) : []) {
    for (const dir of ["", "privacidad", "terminos", "borrar-datos"]) fs.copyFileSync(path.join(VERIFICACION, archivo), path.join(SALIDA, dir, archivo));
  }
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
  copiarLegales();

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
