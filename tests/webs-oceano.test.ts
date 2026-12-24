import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { rutaChrome } from "@/lib/navegador";
import { incluirOceano, pieDimerso } from "@/servicios/webs/oceano";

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
