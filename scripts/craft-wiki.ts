/**
 * Baja https://craft.wiki (la guía de cada app Craft: qué es, cómo se instala, cómo se usa, flujos, IA y
 * problemas) y la deja como conocimiento de Geeper:
 *
 *   docs/craft-wiki/<app>/<página>.md   el texto completo de cada página, en Markdown (para los agentes)
 *   docs/craft-wiki/README.md           índice: qué app conviene para qué y dónde leer cada cosa
 *   src/lib/craft-wiki-indice.json      índice compacto para el asistente de la app (craft-wiki.ts)
 *
 *   pnpm craft-wiki            baja todo de nuevo (unas 400 páginas, ~2 min; sólo texto)
 *   pnpm craft-wiki --app X    sólo una app (y rehace los índices con lo que ya está en disco)
 *
 * La wiki es CC BY-SA 4.0: cada archivo lleva la fuente y la licencia. Los nombres y logos de ArtCraft no
 * entran en esa licencia: aquí sólo va texto.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { aMarkdown, appsDeLaPortada, contenidoPrincipal, enlacesDeApp, indiceDePagina, type AppWiki, type PaginaIndice } from "../src/lib/craft-wiki-html";

const BASE = "https://craft.wiki";
const RAIZ = path.resolve(__dirname, "..");
const DOCS = path.join(RAIZ, "docs", "craft-wiki");
const INDICE = path.join(RAIZ, "src", "lib", "craft-wiki-indice.json");
const MAX_PAGINAS_POR_APP = 250;
const LICENCIA = "CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/)";

const args = process.argv.slice(2);
const soloApp = args.includes("--app") ? args[args.indexOf("--app") + 1] : undefined;
const hoy = new Date().toISOString().slice(0, 10);

async function bajar(ruta: string, intentos = 3): Promise<string> {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(BASE + ruta, { headers: { "User-Agent": "Geeper-docs (+https://craft.wiki/terms/)" }, signal: AbortSignal.timeout(30_000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return await r.text();
    } catch (e) {
      if (i >= intentos) throw new Error(`${ruta}: ${(e as Error).message}`);
      await new Promise((res) => setTimeout(res, 1500 * i));
    }
  }
}

/** Nombre de archivo de una página: `/apps/vectorcraft/workflows/draw/` → `workflows--draw.md`. */
const archivoDe = (slug: string, ruta: string) => {
  const resto = ruta.replace(`/apps/${slug}/`, "").replace(/\/$/, "") || "overview";
  return `${resto.replace(/\//g, "--")}.md`;
};

async function bajarApp(app: AppWiki): Promise<PaginaIndice[]> {
  const pendientes = [...app.rutas];
  const vistas = new Set(pendientes);
  const paginas: PaginaIndice[] = [];
  const dir = path.join(DOCS, app.slug);
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });
  while (pendientes.length && paginas.length < MAX_PAGINAS_POR_APP) {
    const lote = pendientes.splice(0, 4);
    const htmls = await Promise.all(lote.map((r) => bajar(r).then((h) => [r, h] as const, (e: Error) => (console.warn(`  ! ${e.message}`), null))));
    for (const par of htmls) {
      if (!par) continue;
      const [ruta, html] = par;
      for (const otra of enlacesDeApp(html, app.slug)) {
        if (vistas.has(otra)) continue;
        vistas.add(otra);
        pendientes.push(otra);
      }
      const main = contenidoPrincipal(html);
      if (!main) continue;
      const { titulo, markdown } = aMarkdown(main);
      const archivo = archivoDe(app.slug, ruta);
      const cabecera = `<!-- Bajado de ${BASE}${ruta} el ${hoy} con «pnpm craft-wiki». Texto de Craft Wiki, ${LICENCIA}. No editar a mano. -->\n\n`;
      await fs.writeFile(path.join(dir, archivo), cabecera + `# ${titulo}\n\n${markdown}\n`);
      paginas.push(indiceDePagina({ ruta, archivo, titulo, markdown }));
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  // Primero lo general (overview, getting-started…), después el resto en orden alfabético.
  const orden = (a: string) => app.rutas.indexOf(a) === -1 ? 999 : app.rutas.indexOf(a);
  return paginas.sort((a, b) => orden(a.ruta) - orden(b.ruta) || a.ruta.localeCompare(b.ruta));
}

/** Lee lo que ya está en disco de una app (para rehacer los índices sin volver a bajarla). */
async function leerApp(app: AppWiki): Promise<PaginaIndice[]> {
  const dir = path.join(DOCS, app.slug);
  const archivos = (await fs.readdir(dir).catch(() => [] as string[])).filter((f) => f.endsWith(".md"));
  const out: PaginaIndice[] = [];
  for (const archivo of archivos) {
    const texto = await fs.readFile(path.join(dir, archivo), "utf8");
    const ruta = /Bajado de https:\/\/craft\.wiki(\S+) /.exec(texto)?.[1] ?? `/apps/${app.slug}/${archivo.replace(/\.md$/, "").replace(/--/g, "/")}/`;
    const cuerpo = texto.replace(/^<!--.*?-->\s*/s, "");
    const titulo = /^# (.+)$/m.exec(cuerpo)?.[1] ?? archivo;
    out.push(indiceDePagina({ ruta, archivo, titulo, markdown: cuerpo.replace(/^# .+\n+/, "") }));
  }
  const orden = (a: string) => app.rutas.indexOf(a) === -1 ? 999 : app.rutas.indexOf(a);
  return out.sort((a, b) => orden(a.ruta) - orden(b.ruta) || a.ruta.localeCompare(b.ruta));
}

function readme(apps: (AppWiki & { paginas: PaginaIndice[] })[]): string {
  const l = [
    "# Craft Wiki dentro de Geeper",
    "",
    `Copia en Markdown de ${BASE} (bajada el ${hoy} con \`pnpm craft-wiki\`). Es la guía oficial de cada app Craft:`,
    "qué hace, cómo se instala, cómo se usa paso a paso, sus atajos, qué puede hacer una IA con ella y cómo resolver",
    "problemas. Texto de Craft Wiki bajo " + LICENCIA + "; los nombres, logos e íconos de ArtCraft no entran en esa licencia.",
    "",
    "**Cómo usarla (agentes):** para elegir el programa, mira la tabla; para hacer algo con uno, abre su",
    "`overview.md` y después `workflows*.md` (y `ai-agents.md` o `automation.md` si lo vas a manejar por herramientas).",
    "En Geeper cada app se abre desde Media (`src/lib/craft-web.ts`); el asistente de la app lee `src/lib/craft-wiki-indice.json`.",
    "",
    "| App | Categoría | Para qué | Páginas |",
    "|---|---|---|---|",
  ];
  for (const a of apps) {
    const ov = a.paginas.find((p) => p.archivo === "overview.md");
    l.push(`| [${a.nombre}](${a.slug}/overview.md)${a.terceros ? " (de terceros)" : ""} | ${a.categoria} | ${(a.lema || ov?.resumen || "").replace(/\|/g, "/")} | ${a.paginas.length} |`);
  }
  for (const a of apps) {
    l.push("", `## ${a.nombre}`, "");
    for (const p of a.paginas) l.push(`- [${p.titulo}](${a.slug}/${p.archivo})${p.resumen ? `: ${p.resumen}` : ""}`);
  }
  return l.join("\n") + "\n";
}

async function main() {
  const portada = await bajar("/");
  const apps = appsDeLaPortada(portada);
  if (!apps.length) throw new Error("No encontré la lista de apps en la portada de craft.wiki (¿cambió el sitio?).");
  console.log(`craft.wiki: ${apps.length} apps`);
  const conPaginas: (AppWiki & { paginas: PaginaIndice[] })[] = [];
  for (const app of apps) {
    const paginas = !soloApp || soloApp === app.slug ? await bajarApp(app) : await leerApp(app);
    console.log(`  ${app.nombre}: ${paginas.length} páginas`);
    conPaginas.push({ ...app, paginas });
  }
  await fs.writeFile(path.join(DOCS, "README.md"), readme(conPaginas));
  const indice = {
    fuente: BASE,
    licencia: LICENCIA,
    bajado: hoy,
    apps: conPaginas.map(({ rutas: _r, ...a }) => ({
      ...a,
      // El índice compacto no repite el texto: sólo títulos y la primera frase de cada sección.
      paginas: a.paginas.map((p) => ({ ...p, secciones: p.secciones.slice(0, 40) })),
    })),
  };
  await fs.writeFile(INDICE, JSON.stringify(indice) + "\n");
  console.log(`Listo: ${conPaginas.reduce((n, a) => n + a.paginas.length, 0)} páginas en docs/craft-wiki y el índice en src/lib/craft-wiki-indice.json`);
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
