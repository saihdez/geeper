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
