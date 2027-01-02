/**
 * Pone al día las guías de Emil Kowalski (MIT) que Geeper trae incluidas para ShadyAI, desde el clon que
 * `skills-emil` actualiza cada día: `pnpm guias:emil [ruta-del-clon]`. Una skill nueva del repo entra sola.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ORIGEN = "emilkowalski/skills";
/** Swift y Expo: no hay proyectos propios con eso. `choreograph`: la quitó el dueño (ver ~/.claude/skills-quitadas.txt). */
const FUERA = new Set(["write-swift", "animate-expo", "choreograph"]);
const clon = process.argv[2] ?? path.join(os.homedir(), "dev/externos/emilkowalski-skills");
const destino = path.join(import.meta.dirname, "../../src/servicios/shady/packs-guias.json");

const datos = JSON.parse(fs.readFileSync(destino, "utf8"));
const cambios = [];
for (const nombre of fs.readdirSync(path.join(clon, "skills"))) {
  if (FUERA.has(nombre)) continue;
  const contenido = fs.readFileSync(path.join(clon, "skills", nombre, "SKILL.md"), "utf8").trimEnd();
  const antes = datos.skills[nombre];
  if (antes && antes.origen !== ORIGEN) throw new Error(`«${nombre}» ya existe con otro origen: ${antes.origen}`);
  if (antes?.contenido === contenido) continue;
  datos.skills[nombre] = { origen: ORIGEN, contenido };
  datos.locales = datos.locales.filter((n) => n !== nombre);
  cambios.push(nombre);
}
datos.skills = Object.fromEntries(Object.entries(datos.skills).sort(([a], [b]) => (a < b ? -1 : 1)));
fs.writeFileSync(destino, `${JSON.stringify(datos, null, 2)}\n`);
console.log(cambios.length ? `Actualizadas: ${cambios.join(", ")}` : "Las guías ya están al día.");
