import { expect, it } from "vitest";
import { paginaArchify } from "@/servicios/shady/pagina-archify";

function servir(texto: string, diagrama: boolean, corte = 0) {
  const bytes = new TextEncoder().encode(texto);
  const html = new ReadableStream<Uint8Array>({
    start(c) {
      if (corte) c.enqueue(bytes.subarray(0, corte));
      c.enqueue(bytes.subarray(corte));
      c.close();
    },
  });
  return new Response(paginaArchify(html, diagrama)).text();
}

it("carga el visor en head aunque la etiqueta llegue partida y conserva el mapa byte por byte", async () => {
  const html = '<!doctype html><html lang="es"><head><title>Árbol 🌳</title></head><body>' + "á".repeat(5000) + "</body></html>";
  const script = '<script defer src="../../../../archify-vistas.js"></script>';
  for (const corte of [0, 34, 4096, 4097]) {
    expect(await servir(html, false, corte)).toBe(html.replace("<head>", "<head>" + script));
  }
});

it("resuelve los controles de un diagrama sin head conservando el prefijo web", async () => {
  const html = "<!doctype html><main>Diagrama</main>";
  const pagina = await servir(html, true);
  const src = pagina.match(/src="([^"]+)"/)?.[1];
  expect(pagina.startsWith("<!doctype html><script defer")).toBe(true);
  expect(new URL(src!, "https://ejemplo.test/web/api/shady/mapas/demo/diagramas/abc12345/pagina").pathname).toBe("/web/archify-vistas.js");
  expect(pagina.endsWith("<main>Diagrama</main>")).toBe(true);
});
