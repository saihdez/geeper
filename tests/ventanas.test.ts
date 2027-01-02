import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GrupoVentanas, PartesAngosta, Secciones, usePaginado, ventanasDe } from "@/components/ventanas";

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

  it("las secciones van en una fila arriba, abren la que se pide y cada una tiene su ancla", () => {
    const html = renderToStaticMarkup(createElement(Secciones, {
      grupo: "g", etiqueta: "Partes", porDefecto: "b", items: [
        { id: "a", titulo: "A", contenido: "ADENTRO-A" },
        { id: "b", titulo: "B", contenido: "ADENTRO-B" },
      ],
    }));
    expect(html).toContain('aria-orientation="horizontal"');
    expect(html).toContain('id="g-a" data-seccion=""');
    expect(html).toMatch(/data-ventana="g:a" hidden=""/);
    expect(html).not.toMatch(/data-ventana="g:b" hidden/);
  });

  it("una lista larga va de a páginas y una corta no muestra botones", () => {
    const Lista = ({ n }: { n: number }) => {
      const { pagina, botones } = usePaginado(Array.from({ length: n }, (_, i) => i + 1), 3);
      return createElement("div", null, pagina.join(","), botones);
    };
    const larga = renderToStaticMarkup(createElement(Lista, { n: 7 }));
    expect(larga).toContain("1,2,3");
    expect(larga).not.toContain("1,2,3,4");
    expect(larga.match(/<button/g)).toHaveLength(2);
    expect(renderToStaticMarkup(createElement(Lista, { n: 3 }))).not.toContain("<button");
  });

  it("las partes del teléfono están todas en la PC: sólo se ocultan en pantallas angostas", () => {
    const html = renderToStaticMarkup(createElement(PartesAngosta, {
      grupo: "g", etiqueta: "Partes", items: [{ id: "a", titulo: "A", contenido: "ADENTRO-A" }, { id: "b", titulo: "B", contenido: "ADENTRO-B" }],
    }));
    expect(html).not.toContain('hidden=""');
    expect(html).toMatch(/data-ventana="g:b" class="[^"]*max-lg:hidden/);
    // Con «!»: .segmentado está fuera de las capas y le gana a una utilidad común.
    expect(html).toMatch(/role="tablist"[^>]*class="segmentado lg:hidden!"/);
  });
});
