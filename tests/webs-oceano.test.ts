import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { rutaChrome } from "@/lib/navegador";
import { conFauna, incluirOceano, pieDimerso } from "@/servicios/webs/oceano";

it("reconoce el pie de Dimerso de réplicas actuales y anteriores", async () => {
  expect(pieDimerso('<footer id="gw-mxd-footer" data-gw-idioma="en">')).toBe(true);
  expect(pieDimerso('<footer id="gw-mxd-footer"><a href="mailto:hola@dimerso.com">')).toBe(true);
  const otra = { cuerpo: '<footer id="gw-mxd-footer">Otro sitio</footer>', script: "original" };
  await incluirOceano(otra);
  expect(otra.script).toBe("original");
});

// El paquete privado se prepara localmente con scripts/preparar-hallazgos-dimerso.mjs.
it.skipIf(!rutaChrome() || !existsSync(".archify/dimerso-escena/hallazgos.js"))("el pie sin océano muestra las pistas, el pez globo y su ficha sin red", async () => {
  const p = {
    cuerpo: `<footer id="gw-mxd-footer" data-gw-idioma="es">
      <div><i></i></div><div><div><div>${"<button></button>".repeat(8)}</div></div></div>
      <div><button></button></div><div><time></time></div></footer>`,
    script: "",
  };
  await incluirOceano(p);
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({ executablePath: rutaChrome() });
  try {
    const page = await browser.newPage({ offline: true });
    page.setDefaultTimeout(5000);
    await page.setContent(`<!doctype html><html lang="es"><body>${p.cuerpo}<script>${p.script}</script></body></html>`);
    await page.locator("footer [data-school]").waitFor();
    expect(await page.locator('footer button[aria-label^="Pista"]').count()).toBe(8);
    await page.getByRole("button", { name: "Pez globo moteado" }).dispatchEvent("click");
    await page.locator('aside[data-kind="species"]').waitFor();
    expect(await page.locator("footer [data-found]").count()).toBe(1);
    expect(await page.locator("footer time").textContent()).toMatch(/^\d\d:\d\d$/);
  } finally {
    await browser.close();
  }
}, 20000);

it.skipIf(!rutaChrome() || !existsSync(".archify/dimerso-escena/hallazgos.js"))("el diagnóstico conserva destino, subrayado, boya y foco de teclado", async () => {
  const p = {
    cuerpo: `<section data-gw-dive="hero"><a href="pagina-8.html"><span><img alt=""></span><span>Diagnóstico</span></a><a href="https://wa.me/123">WhatsApp</a></section>
      <footer id="gw-mxd-footer" data-gw-idioma="es"></footer>`,
    script: "",
  };
  await incluirOceano(p);
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({ executablePath: rutaChrome() });
  try {
    const page = await browser.newPage({ offline: true });
    await page.setContent(`<!doctype html><style>a{font-size:16px}img{display:block}</style>${p.cuerpo}<script>${p.script}</script>`);
    const a = page.locator("a").first();
    expect(await a.getAttribute("href")).toBe("pagina-8.html");
    const texto = a.locator("span").last();
    expect(await texto.evaluate(e => getComputedStyle(e).textUnderlineOffset)).toBe("6.4px");
    expect(await texto.evaluate(e => getComputedStyle(e).textDecorationColor)).toBe("rgba(255, 138, 61, 0.7)");
    await page.keyboard.press("Tab");
    expect(await texto.evaluate(e => getComputedStyle(e).textDecorationColor)).toBe("rgb(255, 138, 61)");
    expect(await a.locator("img").evaluate(e => getComputedStyle(e).transform)).toBe("matrix(1, 0, 0, 1, 0, -3)");
  } finally {
    await browser.close();
  }
}, 20000);

it.skipIf(!rutaChrome() || !existsSync(".archify/dimerso-escena/hallazgos.js"))("Precios calcula el plan completo y mantiene los enlaces dentro de la réplica", async () => {
  const p = {
    cuerpo: `<main id="gw-mxd-page-content">
      <section id="gw-arma"><a href="?pagina=pagina-18.html">Plan</a></section>
      <section><h2 id="gw-offers-title">Precios</h2><a href="?pagina=pagina-8.html">Contacto</a></section>
      </main><footer id="gw-mxd-footer" data-gw-idioma="es"></footer>`,
    script: "",
  };
  await incluirOceano(p);
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({ executablePath: rutaChrome() });
  try {
    const page = await browser.newPage({ offline: true });
    page.setDefaultTimeout(5000);
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0}</style>${p.cuerpo}<script>${p.script}</script>`);
    const calc = page.locator("#arma");
    await calc.waitFor();
    for (const texto of [/^Booka/, /^Farol y Booka/, /^Delfín/, /^Developers/, /^Guía/, /^Migración/]) {
      await calc.locator("label").filter({ hasText: texto }).first().evaluate(e => (e as HTMLElement).click());
    }
    for (const campo of ["Personas que lo usan", "Sedes"]) {
      await calc.getByLabel("Más: " + campo, { exact: true }).first().evaluate(e => (e as HTMLElement).click());
    }
    const recibo = await calc.locator("#tu-plan").innerText();
    for (const valor of ["₡58.500", "₡6.730", "₡121.500", "₡16.800", "₡53.600"]) expect(recibo).toContain(valor);
    expect(await calc.locator('a[href="?pagina=pagina-18.html"]').count()).toBe(1);
    await page.setViewportSize({ width: 390, height: 850 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  } finally {
    await browser.close();
  }
}, 20000);

it.skipIf(!rutaChrome() || !existsSync(".archify/dimerso-escena/hallazgos.js"))("IA ilumina el párrafo en lectura al bajar y al volver, también en la vista previa", async () => {
  const p = {
    cuerpo: `<main id="gw-mxd-page-content"><div>
      <section id="gw-ai-how"><a href="?pagina=pagina-11.html">Delfín</a></section>
      <section id="gw-ai-day"></section><section id="gw-ai-fears"></section>
    </div></main><footer id="gw-mxd-footer" data-gw-idioma="es"></footer>`,
    script: "",
  };
  await incluirOceano(p);
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({ executablePath: rutaChrome() });
  try {
    const page = await browser.newPage({ offline: true });
    page.setDefaultTimeout(5000);
    await page.setContent(`<!doctype html><html class="js mueve"><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0}</style>${p.cuerpo}<script>${p.script}</script></html>`);
    const textos = page.locator("#gw-ai-how div[data-beat]");
    await textos.first().waitFor();
    for (const width of [2321, 390]) {
      await page.setViewportSize({ width, height: width > 400 ? 1220 : 860 });
      for (const i of [0, 1, 0]) {
        await textos.nth(i).evaluate(e => e.scrollIntoView({ block: "center", behavior: "instant" }));
        await page.waitForFunction(index => {
          const elementos = document.querySelectorAll("#gw-ai-how div[data-beat]");
          return Number(getComputedStyle(elementos.item(index)).opacity) > .95 &&
            Number(getComputedStyle(elementos.item(1 - index)).opacity) < .5;
        }, i);
      }
    }
    expect(await page.locator('#gw-ai-how a[href="?pagina=pagina-11.html"]').count()).toBe(1);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setContent(`<!doctype html><html class="js mueve">${p.cuerpo}<script>${p.script}</script></html>`);
    await textos.first().waitFor();
    expect(await textos.evaluateAll(es => es.every(e => getComputedStyle(e).opacity === "1"))).toBe(true);
  } finally {
    await browser.close();
  }
}, 30000);

it.skipIf(!rutaChrome() || !existsSync(".archify/dimerso-escena/hallazgos.js"))("Contacto sin WebGL conserva la pizarra, los campos y el borrador local", async () => {
  const p = {
    cuerpo: `<main id="gw-mxd-page-content"><section><h1 id="gw-contact-title"></h1>
      <div id="gw-dimerso-contact-form" data-gw-intent="customers"><a href="?pagina=pagina-9.html">Privacidad</a></div>
    </section></main><footer id="gw-mxd-footer" data-gw-idioma="es"></footer>`,
    script: "",
  };
  await incluirOceano(p);
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({ executablePath: rutaChrome(), args: ["--disable-webgl"] });
  try {
    const page = await browser.newPage({ offline: true });
    page.setDefaultTimeout(5000);
    const peticiones: string[] = [];
    page.on("request", req => { if (/^https?:/.test(req.url())) peticiones.push(req.url()); });
    await page.setContent(`<!doctype html><style>*{box-sizing:border-box}section{padding-block:112px}</style>${p.cuerpo}<script>${p.script}</script>`);
    const pizarra = page.locator("[data-slate]");
    await pizarra.waitFor();
    expect(await pizarra.evaluate(e => getComputedStyle(e).backgroundImage)).toContain("linear-gradient");
    expect(await page.locator('[data-tier="static"]').evaluate(e => getComputedStyle(e).paddingTop)).toBe("0px");
    expect(await pizarra.locator("input:not([type=radio])").count()).toBe(4);
    expect(await pizarra.locator("input:checked").inputValue()).toBe("customers");
    expect(await pizarra.locator("a").getAttribute("href")).toBe("?pagina=pagina-9.html");
    await page.fill("#gw-consulta", "Una prueba local");
    await pizarra.locator("button").click();
    expect(await pizarra.locator("textarea[readonly]").inputValue()).toContain("Una prueba local");
    expect(peticiones).toEqual([]);
  } finally {
    await browser.close();
  }
}, 20000);

it.skipIf(!rutaChrome() || !existsSync(".archify/dimerso-escena/submarino.js"))("Servicios sustituye el vídeo por un submarino que sigue las seis paradas", async () => {
  const p = {
    cuerpo: `<main id="gw-mxd-page-content"><div><section><h1 id="gw-services-title"></h1></section>
      <section id="gw-talk"></section><section id="gw-debrief"></section></div>
      <video data-gw-fondo></video></main><footer id="gw-mxd-footer" data-gw-idioma="es"></footer>`,
    script: "",
  };
  await incluirOceano(p);
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({ executablePath: rutaChrome() });
  try {
    const page = await browser.newPage({ offline: true, viewport: { width: 390, height: 800 } });
    page.setDefaultTimeout(12000);
    await page.setContent(`<!doctype html><style>*{box-sizing:border-box;margin:0;padding:0}</style>${p.cuerpo}<script>${p.script}</script>`);
    expect(await page.locator("video[data-gw-fondo]").count()).toBe(0);
    const paradas = page.locator("[data-stop]");
    await paradas.first().waitFor();
    expect(await paradas.count()).toBe(6);
    if (!await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"))) return;
    await page.locator("main canvas[data-ready]").waitFor();
    for (const i of [0, 5, 2]) {
      await paradas.nth(i).evaluate(el => el.scrollIntoView({ behavior: "instant", block: "center" }));
      await page.waitForFunction(n => document.querySelectorAll("[data-stop]").item(n).hasAttribute("data-active"), i);
    }
    await page.locator("[data-sub-kit]").evaluate(el => el.scrollIntoView({ behavior: "instant", block: "center" }));
    await page.locator("[data-sub-kit][data-sub-lit]").waitFor();
    await page.locator("#debrief").evaluate(el => el.scrollIntoView({ behavior: "instant" }));
    await page.locator("main canvas[data-away]").waitFor({ state: "attached" });
  } finally {
    await browser.close();
  }
}, 45000);

it("activa la guía de tortugas y la ballena por sección en ambos idiomas", () => {
  expect(conFauna('<section id="gw-ai-how">')).toBe(true);
  expect(conFauna('<h2 id="gw-about-founder">')).toBe(true);
  expect(conFauna('<a href="#gw-ai-how">')).toBe(false);
});

it.skipIf(!rutaChrome() || !existsSync(".archify/dimerso-escena/fauna.js"))("Nosotros en inglés conserva la guía y la cabecera al entrar sin red", async () => {
  const p = {
    cuerpo: `<header id="gw-header" style="transform: translateY(-100%);opacity:0">About</header>
      <main id="gw-mxd-page-content"><div><img alt=""></div>
      <section><h1 id="gw-about-title"></h1></section>
      <div><section><h2 id="gw-about-founder"></h2></section>
      <section><h2 id="gw-about-stay"></h2></section><section id="gw-about-place"></section></div>
      </main><footer id="gw-mxd-footer" data-gw-idioma="en"></footer>`,
    script: "",
  };
  await incluirOceano(p);
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({ executablePath: rutaChrome() });
  try {
    const page = await browser.newPage({ offline: true, reducedMotion: "reduce" });
    await page.setContent(`<!doctype html><html lang="es"><body>${p.cuerpo}<script>${p.script}</script></body></html>`);
    await page.locator("main [data-guide-id=stay]").waitFor({ state: "attached", timeout: 5000 });
    expect(await page.locator("main canvas").count()).toBe(1);
    expect(await page.locator("html").getAttribute("lang")).toBe("en");
    expect(await page.locator("header#gw-header").evaluate(e => e.getBoundingClientRect().top)).toBeGreaterThanOrEqual(0);
  } finally { await browser.close(); }
}, 20000);
