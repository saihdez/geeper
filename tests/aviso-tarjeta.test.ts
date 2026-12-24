/** Sin aviso de «guarda antes» ni casilla antes de usar la tarjeta de video (docs/DECISIONES.md §63). */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AvisoTarjeta, BotonReintentar, LineaFalta, faltanConGuardar, useGuardeAntes } from "@/components/comun";
import { faltaNuevo } from "@/components/form-nuevo";

/** Una acción de tarjeta mínima, cableada como en las pantallas. */
function Accion({ texto }: { texto?: string }) {
  const g = useGuardeAntes();
  const faltan = faltanConGuardar(g);
  return createElement("div", null,
    createElement(AvisoTarjeta, { g }, texto),
    createElement("button", { disabled: faltan.length > 0 }, "Hacerlo"),
    createElement(LineaFalta, { id: g.idFalta, faltan }));
}

describe("acciones de la tarjeta de video", () => {
  it("el botón queda listo, sin aviso ni casilla", () => {
    const html = renderToStaticMarkup(createElement(Accion));
    expect(html).toBe("<div><button>Hacerlo</button></div>");
  });

  it("el texto propio de la acción sí se muestra", () => {
    const html = renderToStaticMarkup(createElement(Accion, { texto: "Tarda unos 3 minutos." }));
    expect(html).toContain("Tarda unos 3 minutos.");
    expect(html).not.toContain("checkbox");
  });

  it("lo que falta es sólo lo de la acción", () => {
    expect(faltanConGuardar({ guardado: true, idAviso: "a", idFalta: "f" }, ["el tema"])).toEqual(["el tema"]);
    expect(faltaNuevo({ temas: 1, necesitaGpu: true, aceptoGpu: false })).toEqual([]);
    expect(renderToStaticMarkup(createElement(LineaFalta, { id: "f", faltan: [] }))).toBe("");
  });

  it("«Volver a intentar» es un botón directo aunque use la tarjeta", () => {
    const html = renderToStaticMarkup(createElement(BotonReintentar, { usaGpu: true, onClick: () => {} }));
    expect(html).toBe('<button type="button" class="boton">Volver a intentar</button>');
  });
});

const RAIZ = path.resolve(__dirname, "..");
function archivos(dir: string): string[] {
  return readdirSync(path.join(RAIZ, dir)).flatMap((n) => {
    const r = `${dir}/${n}`;
    return statSync(path.join(RAIZ, r)).isDirectory() ? archivos(r) : /\.tsx?$/.test(n) ? [r] : [];
  });
}

describe("el aviso no vuelve", () => {
  it("ninguna pantalla pide guardar antes ni marcar una casilla", () => {
    for (const f of archivos("src")) {
      const s = readFileSync(path.join(RAIZ, f), "utf8");
      expect(s, f).not.toMatch(/Ya guardé lo que tenía abierto|se reinicia sola|Guardé mi trabajo|guarda tu trabajo antes/i);
    }
  });
});
