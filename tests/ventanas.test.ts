import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GrupoVentanas, ventanasDe } from "@/components/ventanas";

describe("ventanas", () => {
  it("muestra sólo la elegida y no monta las perezosas hasta abrirlas", () => {
    const html = renderToStaticMarkup(createElement(GrupoVentanas, {
      grupo: "g", etiqueta: "Partes", items: [
        { id: "a", titulo: "A", contenido: "ADENTRO-A" },
        { id: "b", titulo: "B", contenido: "ADENTRO-B" },
        { id: "c", titulo: "C", perezoso: true, ancla: "llegar-c", contenido: "ADENTRO-C" },
        false,
      ],
    }));
    expect(html).toContain("ADENTRO-A");
    expect(html).toContain("ADENTRO-B"); // montada pero oculta
    expect(html).not.toContain("ADENTRO-C");
    expect(html).toContain('id="llegar-c"');
    expect(html.match(/role="tab"/g)).toHaveLength(3);
    expect(html).toMatch(/data-ventana="g:b" hidden=""/);
  });

  it("encuentra las ventanas que envuelven un lugar, de adentro hacia afuera", () => {
    const nodo = (attr: string | null, padre: object | null) => ({ getAttribute: () => attr, parentElement: padre });
    const paso = nodo("paso:paso-3", null);
    const ajuste = nodo("ajuste:mas", nodo(null, paso));
    const aqui = nodo(null, nodo(null, ajuste));
    expect(ventanasDe(aqui as unknown as Element)).toEqual([["ajuste", "mas"], ["paso", "paso-3"]]);
  });
});
