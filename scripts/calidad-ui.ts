/** Revisa las entradas de navegación sin pulsar botones ni enviar formularios. */
import { chromium, type Locator, type Page } from "playwright-core";
import { ACCESOS_DIRECTOS, DESTINOS } from "../src/lib/destinos";

async function revisarAncho(pagina: Page, main: Locator, width: number, errores: Set<string>) {
  await pagina.setViewportSize({ width, height: 900 });
  await pagina.waitForTimeout(width === 1440 ? 850 : 350);
  if (await main.getByRole("alert").count()) errores.add("alerta visible");
  const desborde = await pagina.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  if (desborde > 1) errores.add(`${width}px desborde ${desborde}px`);
  const titulos = await main.getByRole("heading", { level: 1 }).count();
  if (titulos !== 1) errores.add(`h1 visibles ${titulos}`);
  for (const role of ["button", "link", "textbox", "combobox", "checkbox"] as const) {
    const sinNombre = await main.getByRole(role, { name: "", exact: true }).count();
    if (sinNombre) errores.add(`${role} sin nombre ${sinNombre}`);
  }
}

async function revisarRuta(pagina: Page, ruta: string, errores: Set<string>) {
  await pagina.setViewportSize({ width: 1440, height: 900 });
  const res = await pagina.goto("http://localhost:3300" + ruta, { waitUntil: "domcontentloaded", timeout: 60000 });
  if (!res) errores.add("Navegación sin respuesta HTTP");
  else if (!res.ok()) errores.add("HTTP " + res.status());
  const main = pagina.locator("main#contenido");
  await main.waitFor({ timeout: 8000 });
  await main.getByRole("heading", { level: 1 }).first().waitFor({ timeout: 6000 }).catch(() => {});
  for (const width of [1440, 390]) await revisarAncho(pagina, main, width, errores);
}

async function revisar() {
  const rutas = new Set([...DESTINOS.map(d => d.ruta), ...Object.values(ACCESOS_DIRECTOS)]);
  const pedidos = process.argv.slice(2);
  for (const ruta of pedidos) if (!rutas.has(ruta)) throw new Error("Ruta no registrada " + ruta);
  const destinos = pedidos.length ? new Set(pedidos) : rutas;
  const browser = await chromium.launch();
  let problemas = 0;
  try {
    const pagina = await browser.newPage();
    const errores = new Set<string>();
    pagina.on("pageerror", error => errores.add("JS " + error.name));
    for (const ruta of destinos) {
      errores.clear();
      try {
        await revisarRuta(pagina, ruta, errores);
      } catch (error) {
        errores.add(error instanceof Error ? error.name : "Error");
      }
      if (errores.size) problemas++;
      console.log(ruta, [...errores].join(", ") || "OK");
    }
  } finally {
    await browser.close();
  }
  console.log({ rutas: destinos.size, problemas });
  if (problemas) process.exitCode = 1;
}
void revisar();
