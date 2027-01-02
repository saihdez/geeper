import path from "node:path";
/** Inventario estático reproducible. No ejecuta páginas, proveedores ni trabajos. */
import fs from "node:fs";
import { ACCESOS_DIRECTOS, DESTINOS, destinoActual } from "../src/lib/destinos";
import { MAPA } from "../src/lib/plataforma-mapa";
import { OBJETIVOS, SECCIONES_RECETA } from "../src/lib/workflows-objetivos";
import { HERRAMIENTAS } from "../src/lib/herramientas-inicio";

const archivos = (patron: string) => fs.globSync(patron).map(p => p.replaceAll("\\", "/")).sort();
const paginas = archivos("src/app/**/page.tsx").map(p => p.slice(7,-9) || "/");
const api = archivos("src/app/api/**/route.ts").map(p => p.slice(7,-9));
const accesos: string[] = Object.values(ACCESOS_DIRECTOS).map(r => r.split("?")[0]!);
const rutas = [...DESTINOS.map(d => d.ruta), ...accesos, ...OBJETIVOS.flatMap(o => o.enlace ? [o.enlace.split("?")[0]!] : [])];
const fallos = rutas.filter(r => !paginas.includes(r)).map(r => "Enlace sin página " + r);
const fuentes = new Set(archivos("src/**/*.{ts,tsx}"));
const vistos = new Set<string>();
function seguir(archivo: string) {
  if (vistos.has(archivo)) return;
  vistos.add(archivo);
  const codigo = fs.readFileSync(archivo, "utf8");
  for (const m of codigo.matchAll(/(?:\bfrom\s*|\b(?:import|require)\s*\(?\s*)["']((?:@\/|\.)[^"']+)["']/g)) {
    const base = m[1]!.startsWith("@/") ? "src/" + m[1]!.slice(2) : path.posix.join(path.posix.dirname(archivo), m[1]!);
    const destino = ["", ".tsx", ".ts", "/index.tsx", "/index.ts"].map(ext => base + ext).find(f => fuentes.has(f));
    if (destino) seguir(destino);
  }
}
for (const f of fuentes) if (/^src\/app\/(.*\/)?(page|layout|loading|error|global-error|not-found|template|default|route)\.tsx?$/.test(f)) seguir(f);
const aislados = [...fuentes].filter(f => f.startsWith("src/components/") && !vistos.has(f) && !f.endsWith(".d.ts"));
const confirmaciones: string[] = [];
const entradas = new Map<string, Set<string>>();
for (const archivo of vistos) {
  if (archivo.startsWith("src/app/api/") || archivo === "src/lib/destinos.ts" || archivo.endsWith(".d.ts")) continue;
  const codigo = fs.readFileSync(archivo, "utf8");
  if (archivo.startsWith("src/components/")) {
    const n = [...codigo.matchAll(/\bconfirm\s*\(/g)].length;
    if (n) confirmaciones.push(`- [${archivo.slice(15)}](../${archivo}) (${n})`);
  }
  // Normaliza segmentos interpolados en las direcciones literales.
  for (const m of codigo.matchAll(/["'`](\/(?!\/)(?:\$\{[^}\n]+\}|[\w./-])+)/g)) {
    const ruta = m[1]!.replace(/\$\{[^}]+\}/g, "*").replace(/\/$/, "");
    if (!entradas.has(ruta)) entradas.set(ruta, new Set());
    entradas.get(ruta)!.add(archivo);
  }
}
const patron = (ruta: string) => ruta.replace(/\[[^/]+?\]/g, "*");
const referencias = (ruta: string) => entradas.get(patron(ruta));
// Conexiones que no se pueden reconstruir por coincidencia de URL completa.
// Si desaparece la evidencia, la ruta vuelve automáticamente a revisión.
const indirectas: Record<string, [string, string, string]> = {
  "/api/cuentas/callback/[red]": ["servicios/redes/config.ts", "/api/cuentas/callback/", "Retorno de autorización de redes"],
  "/api/cuentas/callback/formularios": ["servicios/invitaciones/google.ts", "/api/cuentas/callback/formularios", "Retorno de Google"],
  "/api/efectos-animados/[id]": ["components/panel-animados.tsx", "url(/api/efectos-animados/", "Fondo animado en CSS"],
  "/api/fuentes/archivo/[slug]/[archivo]": ["app/api/fuentes/css/route.ts", "/api/fuentes/archivo", "Fuente servida desde CSS"],
  "/api/juegos/[id]/jugar/[[...ruta]]": ["components/juego.tsx", "/jugar/index.html", "Visor de juegos"],
  "/api/medios-libres/[busqueda]/[id]": ["components/buscar-libre.tsx", "/api/medios-libres/${m.busqueda}/${m.id}", "Miniatura y archivo de una foto o un sonido libre"],
  "/api/musica/[id]/archivo": ["components/reproductor.ts", 'urlCancion(c.id, "archivo")', "Canción que suena en «Música»"],
  "/api/musica/[id]/letra": ["components/barra-musica.tsx", 'urlCancion(c.id, "letra")', "Letra de una canción"],
  "/api/musica/[id]/portada": ["components/musica-piezas.tsx", 'urlCancion(c.id, "portada")', "Portada de una canción"],
  "/api/musica/[id]/usar": ["components/musica.tsx", 'urlCancion(c.id, "usar")', "«Usar en mi video»"],
  "/api/proyectos/[id]/ganchos": ["lib/recomendaciones.ts", 'sugerir: "ganchos"', "Sugerencia del panel asistente"],
  "/api/shady/[...ruta]": ["components/shady-tarea.tsx", "/api/shady/tareas", "Tareas de ShadyAI"],
  "/api/shady/pc/[...ruta]": ["components/shady-tarea.tsx", "/api/shady/pc/tareas", "Tareas en la PC"],
  "/api/shady/proyectos/[id]/archivos": ["components/shady-proyectos.tsx", "${base}/archivos", "Archivos del proyecto"],
  "/api/shady/proyectos/[id]/memoria": ["components/shady-proyectos.tsx", "${base}/memoria", "Memoria del proyecto"],
  "/api/sistema": ["components/sistema.tsx", "/api/sistema${forzar", "Actualización del sistema"],
  "/api/webs/[id]/medios/[nombre]": ["lib/webs/diseno.ts", "/api/webs/${id}/medios/", "Medios de una web"],
  "/api/webs/[id]/referencia/[nombre]": ["components/partir-de-web.tsx", "/referencia/screenshot-1440.png", "Captura de referencia"],
  "/api/workflows/archivo/[nombre]": ["app/api/workflows/route.ts", "/api/workflows/archivo/", "Archivo de una receta"],
};
const evidencia: string[] = [];
const pendientes = api.filter(r => {
  if (referencias(r)) return false;
  const pista = indirectas[r];
  if (!pista) return true;
  const [archivo, texto, uso] = pista;
  const fuente = "src/" + archivo;
  if (!vistos.has(fuente) || !fs.readFileSync(fuente, "utf8").includes(texto)) return true;
  evidencia.push(`- \`${r}\` → [${uso}](../${fuente})`);
  return false;
});

const filas = paginas.map(r => {
  const d = destinoActual(r);
  const directo = DESTINOS.find(x => x.ruta === r);
  const via = directo ? (directo.grupo === "aparte" ? "Buscador o pestaña" : "Menú")
    : accesos.includes(r) ? "Acceso directo" : r === "/plantillas" ? "Redirección"
    : referencias(r) ? "Contextual" : "Revisar entrada";
  if (via === "Revisar entrada") fallos.push("Página sin entrada " + r);
  if (!d) fallos.push("Página sin sección " + r);
  return `| \`${r}\` | ${d ? MAPA[d.id].nombre : "Sin sección"} | ${via} | ${referencias(r)?.size ?? 0} |`;
});
for (const d of DESTINOS.filter(d => ["crear","editar","publicar"].includes(d.grupo))) {
  if (!HERRAMIENTAS.some(h => h.ruta === d.ruta)) fallos.push("Falta en Inicio " + d.ruta);
}
for (const s of SECCIONES_RECETA) if (!paginas.includes("/"+s)) fallos.push("Recetas sin destino " + s);
const informe = [
  "# Conexiones de Geeper", "",
  "Se regenera con `pnpm flujos:auditar`. El análisis es estático y no comprueba la ejecución de los servicios.", "",
  `${paginas.length} páginas, ${api.length} rutas de API y ${fallos.length} inconsistencias entre páginas, secciones y enlaces registrados.`, "",
  ...fallos.map(f => "- " + f),
  "## Páginas", "",
  "La última columna cuenta archivos de código con la ruta literal fuera de la API y del registro central. Incluye referencias que podrían no ser enlaces. Las páginas contextuales necesitan datos o se abren desde otra pantalla.", "",
  "| Ruta | Sección | Entrada | Referencias |", "|---|---|---|---:|", ...filas, "",
  "## Workflows", "",
  "Las recetas guardan sus resultados en " + SECCIONES_RECETA.map(s => "`/"+s+"`").join(", ") + ".", "",
  ...OBJETIVOS.map(o => "- `"+o.id+"` → "+(o.enlace ? "`"+o.enlace+"` o receta" : "requiere receta")), "",
  "## Confirmaciones del navegador", "",
  `${confirmaciones.length} archivos con llamadas a confirm(). Revisar la presentación en cada flujo antes de unificarla. Conservar la confirmación en las acciones destructivas.`, "",
  ...confirmaciones.sort(), "",
  "## Componentes por revisar", "",
  `${aislados.length} archivos de src/components sin cadena de importación desde las entradas de Next.js. Se incluyen importaciones de tipos. No se evalúan condiciones ni importaciones calculadas.`, "",
  ...aislados.map(f => "- \`"+f+"\`"), "",
  "## API con conexión indirecta", "",
  "Se comprueba que el archivo sigue conectado y conserva el fragmento que genera la dirección o selecciona la acción.", "",
  ...evidencia, "",
  "## API por verificar", "",
  `${pendientes.length} rutas sin referencia literal ni evidencia indirecta registrada. Pueden recibir peticiones de programas externos, usar enlaces generados o depender de otras rutas. Verificar antes de retirar cualquier servicio.`, "",
  ...pendientes.map(r => "- `"+r+"`"), "",
].join("\n");
fs.writeFileSync("docs/FLUJOS.md", informe);
console.log({ paginas: paginas.length, api: api.length, pendientes, aislados, fallos });
if (fallos.length || pendientes.length || aislados.length) process.exitCode = 1;
