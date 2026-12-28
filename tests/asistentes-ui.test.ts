import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { Asistente } from "@/components/anuncios/asistente";
import { PanelAsistente } from "@/components/panel-asistente";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/components/segunda-mirada", () => ({ SegundaMirada: () => null }));

it("empieza una campaña por el producto y la marca", () => {
  const html = renderToStaticMarkup(createElement(Asistente));
  expect(html).toContain("Qué vendes");
  expect(html).toContain("Nombre de tu marca");
  expect(html).toContain("disabled");
});

it("muestra las primeras tres sugerencias y bloquea acciones si está ocupado", () => {
  const html = renderToStaticMarkup(createElement(PanelAsistente, {
    proyectoId: "demo", version: 1, ocupado: true, editarVarias: vi.fn(), volverA: vi.fn(),
    renderizar: vi.fn(), alinearMusica: vi.fn(), ponerSonidos: vi.fn(),
    datos: { recomendaciones: ["a", "b", "c", "d"].map(id => ({
      id, prioridad: "mejora" as const, area: "sonido" as const, titulo: "Consejo " + id,
      porque: "Ejemplo", accion: "alinearMusica" as const,
    })) },
  }));
  expect(html).toContain("Consejo c");
  expect(html).not.toContain("Consejo d");
  expect(html.match(/disabled=""/g)).toHaveLength(3);
});
