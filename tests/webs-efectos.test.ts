/** «Con vida» y las piezas «Con movimiento» (src/lib/webs/efectos.ts), también en un navegador de verdad. */
import { chromium, type Browser } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rutaChrome } from "@/lib/navegador";
import { aplicar } from "@/lib/webs/acciones";
import { compilar, documento } from "@/lib/webs/compilar";
import { piezasDiseno } from "@/lib/webs/diseno";
import { bloquesConMovimiento, scriptEfectos, tituloPorPalabras } from "@/lib/webs/efectos";
import { Web } from "@/lib/webs/esquema";
import { RELLENO } from "@/lib/webs/plantillas";
import { seccionesIniciales } from "@/lib/webs/textos";
import { esc } from "@/lib/invitaciones/compilar";

const negocio = { nombre: "Pan & <Miel>", preset: "restaurante" as const, idioma: "es", ciudad: "Heredia", whatsapp: "8888 8888" };
const web = Web.parse({ version: 1, id: "pan", negocio, objetivo: "escriban", estilo: { tema: "limpio", movimiento: "vivo" }, secciones: seccionesIniciales(negocio, "escriban"), actualizada: "2026-12-24" });
const bloque = (id: string) => bloquesConMovimiento(web, esc).find((b) => b.id === `geeper-${id}`)!.html;

describe("efectos de las webs", () => {
  it("el título va por palabras sólo con «Con vida», escapado y completo", () => {
    const html = documento(web, compilar(web));
    expect(html).toContain('"js","mueve","vivo"');
    const h1 = /<h1[^>]*>(.*?)<\/h1>/.exec(html)![1]!;
    expect(h1.replace(/<[^>]+>/g, "")).toBe("Pan &amp; &lt;Miel&gt;");
    expect(h1.match(/class="palabra"/g)).toHaveLength(3);
    const suave = aplicar(web, { accion: "movimiento", movimiento: "suave" });
    expect(documento(suave, compilar(suave))).not.toContain('class="palabra"');
  });

  it("no toca un título con marcas adentro ni uno larguísimo", () => {
    for (const h of ["<h1>Hola <b>tú</b></h1>", `<h1>${"una ".repeat(20)}</h1>`]) expect(tituloPorPalabras(h)).toBe(h);
  });

  it("la página lleva sólo el código de las piezas que usa", () => {
    expect(scriptEfectos("<p>g-cinta</p>")).toBe("");
    const js = scriptEfectos(bloque("cinta"));
    expect(js).toContain(".g-cinta");
    expect(js).not.toContain(".g-puntos");
    expect(js).not.toContain("</script");
  });

  it("lo que hay que escribir se avisa antes de publicar", () => {
    for (const id of ["cinta", "palabras", "cifras", "desliza", "funde", "crece", "lupa", "enfoca", "pila"]) expect(bloque(id), id).toMatch(RELLENO);
    expect(bloque("puntos")).toContain("Pan &amp; &lt;Miel&gt;");
  });
});

describe.skipIf(!rutaChrome())("en el navegador", () => {
  let nav: Browser;
  beforeAll(async () => { nav = await chromium.launch({ executablePath: rutaChrome() }); });
  afterAll(async () => { await nav?.close(); });

  async function abrir(html: string, op: { quieto?: boolean; ancho?: number; js?: boolean; web?: Web } = {}) {
    const w = op.web ?? web;
    const page = await nav.newPage({ viewport: { width: op.ancho ?? 1440, height: 900 }, reducedMotion: op.quieto ? "reduce" : "no-preference", javaScriptEnabled: op.js ?? true });
    const errores: string[] = [];
    page.on("pageerror", (e) => errores.push(e.message));
    await page.setContent(documento(w, piezasDiseno(w, { html, css: "" }, () => null), { letrasCss: "" }));
    return { page, errores };
  }
  const todas = ["puntos", "cinta", "palabras", "cifras", "desliza", "funde", "crece", "lupa", "enfoca", "pila"].map(bloque).join("\n").replace("Escribe aquí tu número", "1.250 panes");

  it("los números suben y terminan exactos, y las palabras se quedan en la última", async () => {
    const { page, errores } = await abrir(todas);
    await page.locator(".g-cifras").scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector(".g-cifras b")!.hasAttribute("aria-label"));
    await page.waitForFunction(() => document.querySelector(".g-cifras b")!.textContent === "1.250 panes", null, { timeout: 5000 });
    await page.locator(".g-palabras").scrollIntoViewIfNeeded();
    await page.waitForFunction(() => document.querySelector(".g-palabras b:last-child")!.classList.contains("va"), null, { timeout: 8000 });
    expect(await page.locator(".g-palabras .va").count()).toBe(1);
    expect(errores).toEqual([]);
  });

  it("la cinta se puede pausar y las fotos se pasan con botones", async () => {
    const { page } = await abrir(todas);
    await page.getByRole("button", { name: "Pausar el movimiento" }).click();
    expect(await page.locator(".g-cinta ul").first().evaluate((e) => getComputedStyle(e).animationPlayState)).toBe("paused");
    await page.getByRole("button", { name: "Más fotos" }).click();
    await page.waitForFunction(() => document.querySelector(".g-desliza")!.scrollLeft > 100);
  });

  it("las fotos se funden de a una, crecen al tocarlas y vuelven con el foco en su lugar", async () => {
    const { page, errores } = await abrir(todas);
    expect(await page.locator(".g-funde img.va").count()).toBe(1);
    await page.getByRole("button", { name: "Foto siguiente" }).click();
    expect(await page.locator(".g-funde img").evaluateAll((l) => l.findIndex((x) => x.classList.contains("va")))).toBe(1);
    const chica = page.locator(".g-fotos img").nth(2);
    await chica.focus();
    await page.keyboard.press("Enter");
    await page.waitForSelector(".g-visor[open]");
    await page.waitForFunction(() => document.getAnimations().every((a) => !(a.effect as KeyframeEffect).pseudoElement?.includes("view-transition")));
    await page.keyboard.press("Escape");
    await page.waitForSelector(".g-visor:not([open])", { state: "attached" });
    expect(await chica.evaluate((e) => e === document.activeElement)).toBe(true);
    expect(errores).toEqual([]);
  });

  it("la fila crece cerca del ratón y el título termina entero y nítido", async () => {
    const { page, errores } = await abrir(todas);
    const fotos = page.locator(".g-lupa img");
    await fotos.nth(2).hover();
    const aumentos = () => fotos.evaluateAll((l) => l.map((x) => Number((x as HTMLElement).style.getPropertyValue("--aumento"))));
    const [, vecina, centro, , , lejos] = await aumentos();
    expect(centro).toBeGreaterThan(vecina!);
    expect(vecina).toBeGreaterThan(lejos!);
    expect(lejos).toBe(1);
    await page.locator(".g-enfoca").scrollIntoViewIfNeeded();
    await page.waitForSelector(".g-enfoca.va");
    expect(await page.locator(".g-enfoca").textContent()).toBe("Escribe aquí una frase corta que valga la pena leer");
    expect(await page.locator(".g-enfoca .palabra").count()).toBe(10);
    expect(errores).toEqual([]);
  });

  it.each([["reducir movimiento", { quieto: true }], ["sin JavaScript", { js: false }], ["«Ninguno»", { web: aplicar(web, { accion: "movimiento", movimiento: "ninguno" }) }]])("con %s todo queda quieto y a la vista", async (_, op) => {
    const { page } = await abrir(`${compilar(web).cuerpo}${todas}`, op);
    const escondidos = await page.locator("h1,h2,h3,p,li,.g-palabras b").evaluateAll((l) => l.filter((e) => { for (let x: Element | null = e; x; x = x.parentElement) if (getComputedStyle(x).opacity === "0") return true; return false; }).map((e) => e.textContent));
    expect(escondidos).toEqual([]);
    expect(await page.locator(".corre,.cambia,.g-puntos canvas").count()).toBe(0);
    if (!("js" in op)) expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  });

  it.each([320, 390, 1440])("nada se sale a %i px", async (ancho) => {
    const { page } = await abrir(`${compilar(web).cuerpo}${todas}`, { ancho });
    expect(await page.evaluate(() => document.body.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}, 60_000);
