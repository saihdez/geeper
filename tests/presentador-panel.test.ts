import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { PanelPresentador } from "@/components/panel-presentador";

const panel = vi.hoisted(() => ({ abrir: false, datos: {} as Record<string, unknown> }));
vi.mock("@/components/selector-modelo", () => ({ SelectorModelo: () => null }));
vi.mock("@/components/comun", async (original) => ({
  ...(await original<typeof import("@/components/comun")>()),
  useSondeo: (url: string) => ({ datos: url.includes("/presentador") ? panel.datos : null }),
}));
// En el servidor no hay eventos de apertura. El primer estado booleano controla el panel.
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return { ...react, useState(valor: unknown) {
    if (panel.abrir && valor === false) {
      panel.abrir = false;
      valor = true;
    }
    return react.useState(valor);
  } };
});

function pintar(cambios: Record<string, unknown>) {
  panel.abrir = true;
  panel.datos = {
    formato: "9:16", zonas: [], wan2gp: { listo: true }, estado: {}, trabajos: [], calidades: [],
    avatares: [{ id: "a", nombre: "Ana", retrato: "/foto" }], ...cambios,
  };
  return renderToStaticMarkup(createElement(PanelPresentador, {
    proyectoId: "p", escenas: [], ocupado: false, alCambiar: vi.fn(), usarVoz: vi.fn(),
  }));
}

it("sin plan deja desactivado el botón para poner al presentador", () => {
  expect(pintar({})).toMatch(/disabled=""[^>]*>Poner el presentador</);
});

it("respeta la ubicación guardada y ofrece generar de nuevo", () => {
  const html = pintar({
    marcoActual: { esquina: "arriba-izquierda", forma: "redondeado", tamano: 0.45 },
    estado: { burbuja: true, avatar: "a" }, plan: { segundos: 12, notas: ["Nota de prueba"], avisos: [] },
  });
  expect(html).toContain('value="arriba-izquierda" selected=""');
  expect(html).toContain("Nota de prueba");
  expect(html).toContain("Ya está en ese lugar");
  expect(html).toContain("Generar el presentador otra vez");
});

it("durante un trabajo reemplaza las acciones por avance y cancelación", () => {
  const html = pintar({ trabajos: [{ id: "t", estado: "corriendo", etapa: "Procesando", progreso: 40 }] });
  expect(html).toContain("Procesando");
  expect(html).toContain("Cancelar");
  expect(html).not.toContain("Poner el presentador");
});
