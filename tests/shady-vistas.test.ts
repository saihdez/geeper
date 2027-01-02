import path from "node:path";
import { expect, it } from "vitest";
import { rutaChrome } from "@/lib/navegador";

const chrome = rutaChrome();

it.skipIf(!chrome)("conserva el Atlas y permite recorrer módulos e importaciones en ambos sentidos", async () => {
  const { chromium } = await import("playwright-core");
  const navegador = await chromium.launch({ executablePath: chrome });
  try {
    const pagina = await navegador.newPage();
    const datos = {
      modules: [{ id: "api" }, { id: "lib" }],
      files: [["api/app.ts", 0, 20], ["lib/core.ts", 1, 10], ["lib/data.ts", 1, 8]],
      edges: [[0, 1], [1, 2]],
    };
    await pagina.setContent(`<header class="header"><h1>demo</h1></header>
      <main class="container">Atlas</main>
      <script type="application/json" id="bauify-atlas-data">${JSON.stringify(datos)}</script>`);
    await pagina.addScriptTag({ path: path.join(process.cwd(), "public", "archify-vistas.js") });
    const original = pagina.locator("main");
    expect(await original.isVisible()).toBe(true);
    await pagina.getByRole("button", { name: "Runtime Architecture" }).click();
    expect(await pagina.locator(".runtime .lane").count()).toBe(3);
    await pagina.locator(".runtime .step").nth(1).click();
    expect(await pagina.locator(".runtime .lane").count()).toBe(2);
    await pagina.getByRole("button", { name: "Arquitectura" }).click();
    expect(await original.isVisible()).toBe(false);
    expect(await pagina.locator(".module").count()).toBe(2);
    await pagina.getByRole("button", { name: /lib\/core.ts/ }).click();
    const lados = pagina.locator(".side");
    expect(await lados.first().innerText()).toContain("api/app.ts");
    expect(await lados.last().innerText()).toContain("lib/data.ts");
    await lados.last().getByRole("button").click();
    expect(await pagina.locator(".focus b").innerText()).toBe("data.ts");
    await pagina.getByRole("searchbox").fill("app.ts");
    await pagina.keyboard.press("Enter");
    expect(await pagina.locator(".focus b").innerText()).toBe("app.ts");
    await pagina.getByRole("button", { name: "Mapa completo" }).click();
    expect(await original.isVisible()).toBe(true);
  } finally {
    await navegador.close();
  }
}, 15000);

it.skipIf(!chrome)("el visor aislado sigue el tema de Geeper sin perder el archivo elegido", async () => {
  const { chromium } = await import("playwright-core");
  const navegador = await chromium.launch({ executablePath: chrome });
  try {
    const pagina = await navegador.newPage();
    await pagina.route("https://geeper.test/**", async route => {
      const url = new URL(route.request().url());
      if (url.pathname === "/archify-vistas.js") {
        await route.fulfill({ path: path.join(process.cwd(), "public", "archify-vistas.js"), contentType: "text/javascript" });
        return;
      }
      const datos = { modules: [{ id: "app" }], files: [["a.ts", 0, 2], ["b.ts", 0, 1]], edges: [[0, 1]] };
      const body = url.pathname === "/" ? '<iframe sandbox="allow-scripts" src="/mapa?geeper=1"></iframe>' :
        `<html data-analysis-mode="standalone"><header class="header"><h1>demo</h1></header><main class="container">Atlas</main>
        <script type="application/json" id="bauify-atlas-data">${JSON.stringify(datos)}</script>
        <script src="/archify-vistas.js"></script>`;
      await route.fulfill({ body, contentType: "text/html" });
    });
    await pagina.goto("https://geeper.test/");
    const tema = (modo: string) => pagina.evaluate(tema => {
      document.querySelector("iframe")!.contentWindow!.postMessage({
        tipo: "geeper:visor", tema, vista: "network", colores: { panel: "#123456" },
      }, "*");
    }, modo);
    await tema("dark");
    const marco = pagina.frameLocator("iframe");
    await marco.getByRole("searchbox").fill("b.ts");
    await pagina.keyboard.press("Enter");
    await tema("light");
    await marco.locator('html[data-theme="light"]').waitFor();
    expect(await marco.locator(".focus b").innerText()).toBe("b.ts");
    expect(await marco.locator("html").evaluate(el => el.style.getPropertyValue("--panel"))).toBe("#123456");
    expect(await marco.locator("header").isVisible()).toBe(false);
    expect(await pagina.locator("iframe").evaluate(el => (el as HTMLIFrameElement).contentDocument === null)).toBe(true);
  } finally {
    await navegador.close();
  }
}, 15000);
