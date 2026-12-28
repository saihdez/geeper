import path from "node:path";
import { describe, expect, it } from "vitest";
import { archivoNocturna, appEscritorio, programa } from "@/lib/craft-escritorio";
import { aMarkdown, appsDeLaPortada, contenidoPrincipal, enlacesDeApp, indiceDePagina } from "@/lib/craft-wiki-html";
import { guiaDe, programasPara, WIKI } from "@/lib/craft-wiki";
import { entornoCompilar, rutaCargo } from "@/lib/compilar-craft";
import { APPS_CRAFT, paginaRelease } from "@/lib/craft-web";
import { SISTEMA, exe } from "@/lib/plataforma";
import { appConChat } from "@/servicios/programa-chat";
import { instrucciones } from "@/lib/programa-chat-texto";
import { promptChat } from "@/lib/chat-asistente";
import { ESTUDIO } from "@/lib/rutas";

const PORTADA = `
<p class="wiki-sidebar-label">GUIDES</p>
<details class="wiki-app-group" data-name="connect an ai assistant"><summary><span>Connect an AI assistant</span></summary>
  <a href="/apps/connect-ai/overview/"><span>Overview</span></a></details>
<p class="wiki-sidebar-label">OFFICIAL APPS</p>
<p class="wiki-sidebar-category">Audio</p>
<details class="wiki-app-group" data-name="loopcraft"><summary><img src="x"><span>Loop<span>Craft</span></span></summary>
  <a href="/apps/loopcraft/overview/"><span>Overview</span></a><a href="/apps/loopcraft/workflows/"><span>Workflows</span></a></details>
<p class="wiki-sidebar-label">THIRD-PARTY APPS</p>
<details class="wiki-app-group" data-name="mailcraft"><summary><span>Mail<span>Craft</span></span></summary>
  <a href="/apps/mailcraft/overview/"><span>Overview</span></a></details>
<a class="app-tile" href="/apps/loopcraft/overview/" style="" aria-label="LoopCraft: Pattern-based music workstation">`;

const PAGINA = `<html><nav>menú</nav><main data-pagefind-body><h1 id="_top">AI agents</h1>
<div class="sl-markdown-content"><p>Everything is a <strong>command</strong>. See <a href="/apps/connect-ai/overview/">Connect</a>.</p>
<aside aria-label="Caution" class="starlight-aside"><p class="starlight-aside__title" aria-hidden="true">Caution</p><div><p>Only trusted assistants.</p></div></aside>
<div class="sl-heading-wrapper"><h2 id="find">Find the CLI</h2><a href="#find"><span class="sr-only">Section titled “Find the CLI”</span></a></div>
<table><thead><tr><th>Install</th><th>Where</th></tr></thead><tbody><tr><td>Linux</td><td><code>/usr/bin/x-cli</code></td></tr></tbody></table>
<ol><li><p>Open the app.</p></li><li><p>Press <kbd>I</kbd> &amp; <kbd>O</kbd>.</p></li></ol>
<div class="expressive-code"><figure class="frame"><figcaption class="header"><span class="sr-only">Terminal window</span></figcaption><pre data-language="bash"><code><div class="ec-line"><div class="code"><span>claude mcp add x</span></div></div><div class="ec-line"><div class="code">x-cli mcp</div></div></code></pre><button>Copy</button></figure></div>
</div><footer>Previous</footer></main></html>`;

describe("craft.wiki → Markdown", () => {
  it("lee las apps de la portada con su categoría, lema y páginas", () => {
    const apps = appsDeLaPortada(PORTADA);
    expect(apps.map((a) => a.slug)).toEqual(["connect-ai", "loopcraft", "mailcraft"]);
    expect(apps[0]!.categoria).toBe("Guides");
    expect(apps[1]).toMatchObject({ nombre: "LoopCraft", categoria: "Audio", lema: "Pattern-based music workstation", terceros: false });
    expect(apps[1]!.rutas).toEqual(["/apps/loopcraft/overview/", "/apps/loopcraft/workflows/"]);
    expect(apps[2]).toMatchObject({ categoria: "Third-party", terceros: true });
  });

  it("convierte el cuerpo: título aparte, notas, tablas, pasos y código, sin menús ni anclas", () => {
    const main = contenidoPrincipal(PAGINA)!;
    expect(main).not.toContain("menú");
    const { titulo, markdown } = aMarkdown(main);
    expect(titulo).toBe("AI agents");
    expect(markdown).toContain("Everything is a **command**. See [Connect](https://craft.wiki/apps/connect-ai/overview/).");
    expect(markdown).toContain("> **Caution:** Only trusted assistants.");
    expect(markdown).toContain("## Find the CLI");
    expect(markdown).not.toContain("Section titled");
    expect(markdown).toContain("| Install | Where |\n| --- | --- |\n| Linux | `/usr/bin/x-cli` |");
    expect(markdown).toContain("1. Open the app.");
    expect(markdown).toContain("2. Press `I` & `O`.");
    expect(markdown).toContain("```\nclaude mcp add x\nx-cli mcp\n```");
    expect(markdown).not.toMatch(/Copy|Previous|Terminal window/);
  });

  it("el índice de una página guarda cada sección con su primera frase", () => {
    const i = indiceDePagina({ ruta: "/apps/x/a/", archivo: "a.md", titulo: "A", markdown: "Intro one. Two.\n\n## Trim\n\n| a |\n\nCuts clips. More.\n\n## Color\n\n- Wheels" });
    expect(i.resumen).toBe("Intro one.");
    expect(i.secciones).toEqual([{ titulo: "Trim", resumen: "Cuts clips." }, { titulo: "Color", resumen: "Wheels" }]);
  });

  it("encuentra los enlaces a otras páginas de la misma app", () => {
    expect(enlacesDeApp('<a href="/apps/vectorcraft/draw/">d</a><a href="/apps/photocraft/x/">p</a><a href="/apps/vectorcraft/draw/#pen">', "vectorcraft")).toEqual(["/apps/vectorcraft/draw/"]);
  });
});

describe("qué programa conviene (sin IA)", () => {
  // craft.wiki todavía no tiene página de NoteCraft.
  const SIN_PAGINA = new Set(["notecraft"]);
  it("el índice trae todas las apps de Media que están en la wiki", () => {
    const enWiki = new Set(WIKI.apps.map((a) => a.slug));
    for (const a of APPS_CRAFT) if (!SIN_PAGINA.has(a.app)) expect(enWiki.has(a.app), a.app).toBe(true);
  });

  it.each([
    ["quiero hacer un logo para mi marca", "vectorcraft"],
    ["necesito una base musical para el video", "loopcraft"],
    ["cortar una pegatina en vinilo", "stencilcraft"],
    ["quitar el fondo de una foto", "photocraft"],
    ["grabar mi voz y limpiar el ruido", "soundcraft"],
    ["hacer una presentación para clientes", "deckcraft"],
    ["mejorar el color de mis fotos", "lightcraft"],
    ["generar una imagen con ia", "artcraft"],
    ["cómo calco una imagen en VectorCraft", "vectorcraft"],
  ])("«%s» → %s", (pedido, app) => {
    expect(programasPara(pedido)[0]?.app).toBe(app);
  });

  it("no sugiere nada para lo que ningún programa hace", () => {
    expect(programasPara("receta de pizza")).toEqual([]);
    expect(programasPara("instalar algo nuevo")).toEqual([]);
  });

  it("la guía pone primero lo que tiene que ver con el pedido y respeta el largo", () => {
    const g = guiaDe("vectorcraft", { pedido: "trace an image", max: 3000 })!;
    expect(g.startsWith("VectorCraft")).toBe(true);
    expect(g.length).toBeLessThanOrEqual(3000);
    expect(g.indexOf("Trace an image")).toBeGreaterThan(0);
    expect(guiaDe("artcraft")).toContain("ArtCraft Studio");
    expect(guiaDe("no-existe")).toBeNull();
  });

  it("la guía llega a la IA del chat y al asistente de cada programa", () => {
    const d = { mensaje: "hola", pagina: "Inicio", acciones: [], recomendaciones: [], historial: [] };
    expect(promptChat(d)).not.toContain("Lo que sabes de Geeper");
    expect(promptChat(d, "LoopCraft (Pattern-based music workstation).")).toContain("Lo que sabes de Geeper:\nLoopCraft");
    expect(instrucciones("FilmCraft", "/tmp/x", "FilmCraft guide")).toContain("Guía oficial de FilmCraft (craft.wiki, en inglés)");
    expect(instrucciones("FilmCraft", "/tmp/x")).not.toContain("craft.wiki");
  });
});

describe("apps nocturnas (LoopCraft, StencilCraft)", () => {
  it("se instalan como programa, con el archivo -nightly de su sistema", () => {
    expect(appEscritorio("loopcraft")?.nocturna).toBe(true);
    expect(appEscritorio("stencilcraft")?.nocturna).toBe(true);
    expect(archivoNocturna("loopcraft", "0.1.1-nightly.1", "linux")).toEqual({ archivo: "loopcraft-0.1.1-nightly.1-linux-x86_64-nightly.tar.gz", extraer: "tar" });
    expect(archivoNocturna("loopcraft", "0.1.1-nightly.1", "windows")).toEqual({ archivo: "loopcraft-0.1.1-nightly.1-windows-x86_64-nightly.zip", extraer: "zip" });
  });

  it("el programa es el lanzador suelto en la raíz (no traen <app>-cli)", () => {
    expect(programa("stencilcraft")).toBe(path.join(ESTUDIO, "stencilcraft-escritorio", "actual", exe("stencilcraft")));
    if (SISTEMA === "linux") expect(programa("anicraft")).toBe(path.join(ESTUDIO, "anicraft-escritorio", "actual", "bin", "anicraft"));
  });

  it("las nocturnas, ArtCraft, Avnac y el taller se usan mirando su pantalla", () => {
    for (const app of ["loopcraft", "stencilcraft", "artcraft", "avnac", "craft-anything"]) expect(appConChat(app)?.conCanal, app).toBe(false);
    expect(appConChat("vectorcraft")?.conCanal).toBe(true);
    expect(appConChat("no-existe")).toBeNull();
    expect(appConChat("filmcraft")?.nombre).toBe("FilmCraft");
  });
});

describe("apps que se compilan (FontCraft)", () => {
  const fontcraft = APPS_CRAFT.find((a) => a.app === "fontcraft")!;

  it("van fijadas a un commit completo y su página es el código", () => {
    expect(fontcraft.compilar?.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(paginaRelease(fontcraft)).toBe("https://github.com/storytold/fontcraft");
    expect(programa("fontcraft")).toBe(path.join(ESTUDIO, "fontcraft-escritorio", "actual", exe("fontcraft")));
    expect(appConChat("fontcraft")).toMatchObject({ nombre: "FontCraft", conCanal: false });
  });

  it("encuentra cargo de rustup aunque no esté en el PATH", () => {
    expect(rutaCargo("/h", (p) => p === "/h/.cargo/bin/cargo")).toBe("/h/.cargo/bin/cargo");
    expect(rutaCargo("/h", () => false)).toBeNull();
  });

  it("suma las bibliotecas abiertas sin sudo sólo si están", () => {
    const pc = "/h/.local/opt/craft-deps/raiz/usr/lib/x86_64-linux-gnu/pkgconfig";
    const con = entornoCompilar("/h", (p) => p === pc, { PATH: "/usr/bin", PKG_CONFIG_PATH: "/x" });
    expect(con.PKG_CONFIG_PATH).toBe(`${pc}${path.delimiter}/x`);
    expect(con.PATH).toBe(`/h/.cargo/bin${path.delimiter}/usr/bin`);
    expect(entornoCompilar("/h", () => false, { PATH: "/usr/bin" }).PKG_CONFIG_PATH).toBeUndefined();
  });
});

describe("tutoriales de ArtCraft", () => {
  it("la guía de ArtCraft los suma, con el más relevante primero, sin pasarse del espacio", async () => {
    const { guiaDe } = await import("@/lib/craft-wiki");
    const g = guiaDe("artcraft", { pedido: "convertir una imagen en objeto 3D", max: 6000 })!;
    expect(g).toContain("Tutoriales oficiales");
    expect(g.indexOf("De imagen 2D a objeto 3D")).toBeLessThan(g.indexOf("Editor 2D: armar"));
    expect(g.length).toBeLessThanOrEqual(6000);
    expect(guiaDe("vectorcraft")).not.toContain("Tutoriales oficiales");
  });

  it("docs/artcraft-tutoriales.md está al día (pnpm plataforma:mapa)", async () => {
    const fs = await import("node:fs");
    const { documentoTutorialesArtcraft, TUTORIALES_ARTCRAFT } = await import("@/lib/artcraft-tutoriales");
    expect(fs.readFileSync("docs/artcraft-tutoriales.md", "utf8")).toBe(documentoTutorialesArtcraft());
    for (const t of TUTORIALES_ARTCRAFT) expect(t.video).toMatch(/^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/);
  });
});
