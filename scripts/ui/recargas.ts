/**
 * Comprueba que Inicio conserva el filtro al cambiar de negocio con el recargador de Next conectado.
 * Uso con Geeper en vivo abierto: pnpm tsx scripts/ui/recargas.ts
 */
import { chromium } from "playwright-core";
import { rutaChrome } from "../../src/lib/navegador";
import { HERRAMIENTAS } from "../../src/lib/herramientas-inicio";

async function comprobar() {
  const base = new URL(process.env.GEEPER_URL ?? "http://127.0.0.1:3300");
  const navegador = await chromium.launch({ executablePath: rutaChrome(), args: ["--disable-gpu"] });
  try {
    const pagina = await navegador.newPage({ serviceWorkers: "block" });
    pagina.setDefaultTimeout(10_000);
    let cargas = 0;
    let desfase = false;
    let errores = 0;
    const lista = { activo: "empresa", negocios: [
      { id: "empresa", nombre: "Tienda Central", enlace: "-" },
      { id: "producto", empresa: "empresa", nombre: "Café Brisa", enlace: "-" },
    ] };
    pagina.on("pageerror", () => errores++);
    // Sólo la interfaz y su conexión de desarrollo. No consulta proyectos ni activa servicios.
    await pagina.route("**/*", (r) => {
      const pedido = r.request();
      const url = new URL(pedido.url());
      if (url.origin !== base.origin) return r.abort();
      // Los cambios se quedan en esta prueba. Ninguna escritura llega a Geeper.
      if (url.pathname === "/api/negocios" && pedido.method() === "POST") {
        const { accion, id } = pedido.postDataJSON();
        if (accion !== "activar" || !lista.negocios.some((n) => n.id === id)) return r.abort();
        lista.activo = id;
        return r.fulfill({ json: { lista } });
      }
      if (pedido.method() !== "GET") return r.abort();
      if (url.pathname === "/api/negocios") return r.fulfill({ json: { lista } });
      if (url.pathname === "/api/fuentes/css") return r.fulfill({ contentType: "text/css", body: "" });
      if (url.pathname === "/api/eventos") return r.fulfill({ status: 204 });
      if (url.pathname === "/api/sistema/motor") return r.fulfill({ json: { vivo: true } });
      if (url.pathname.startsWith("/api/")) return r.fulfill({ contentType: "application/json", body: "null" });
      if (pedido.isNavigationRequest() && pedido.frame() === pagina.mainFrame()) cargas++;
      return r.continue();
    });
    pagina.on("websocket", (socket) => {
      socket.on("framereceived", ({ payload }) => {
        if (typeof payload === "string" && payload.includes("HMR hash mismatch")) desfase = true;
      });
    });
    // Espera a que React esté escuchando antes de escribir en el campo.
    await Promise.all([
      pagina.waitForRequest("**/api/sistema/motor", { timeout: 90_000 }),
      pagina.goto(base.href, { waitUntil: "commit", timeout: 90_000 }),
    ]);
    const filtro = pagina.locator('main input[type="search"]');
    const tarjetas = pagina.locator("main section li:visible");
    const inicio = pagina.locator("main #negocio-inicio");
    const panel = pagina.locator("#negocio-en-uso");
    try {
      await filtro.fill("workflows");
      for (const [selector, id] of [[inicio, "producto"], [panel, "empresa"]] as const) {
        await selector.selectOption(id);
        await pagina.waitForFunction((valor) =>
          ["#negocio-inicio", "#negocio-en-uso"].every((s) => {
            const campo = document.querySelector<HTMLSelectElement>(s);
            return campo && !campo.disabled && campo.value === valor;
          }), id);
        if (lista.activo !== id || pagina.url() !== base.href) throw new Error("No se cambió el negocio en Inicio.");
      }
      await pagina.waitForTimeout(5_000);
      if (await filtro.inputValue() !== "workflows" || await tarjetas.count() !== 1) throw new Error("Se perdió la búsqueda.");
      await filtro.clear();
      await pagina.waitForFunction((n) => document.querySelectorAll("main section li").length === n, HERRAMIENTAS.length);
    } finally {
      console.log(`Cargas de Inicio: ${cargas}. HMR hash mismatch: ${desfase ? "sí" : "no"}.`);
    }
    if (cargas !== 1 || desfase) throw new Error("Inicio se recargó solo.");
    if (errores || await tarjetas.count() !== HERRAMIENTAS.length) throw new Error("Inicio no terminó de cargar correctamente.");
    console.log(`Búsqueda estable. Al borrarla vuelven las ${await tarjetas.count()} herramientas.`);
  } finally {
    await navegador.close();
  }
}

void comprobar().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Falló la prueba de Inicio.");
  process.exitCode = 1;
});
