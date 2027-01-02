import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AJUSTES_INICIALES, ConfiguracionMedia } from "@/components/media-ajustes";

const traducir = vi.fn((clave: string) => clave);

vi.mock("next-intl", () => ({
  useLocale: () => "es",
  useTranslations: () => traducir,
}));

it.each([
  ["apps", "apps.dondeTitulo", "lat.origen"],
  ["actualizaciones", "act.catalogo", "lat.queHayNuevo"],
  ["apariencia", "apa.comoTitulo", "lat.asiSeVera"],
  ["almacenamiento", "alm.espacio", "lat.disco"],
  ["fuentes", "fue.deDonde", "alm.letras"],
  ["avanzado", "avz.revisarEquipo", "lat.diagnostico"],
  ["extra", "centro adicional", "lateral adicional"],
])("muestra los dos paneles de %s", (inicial, centro, lateral) => {
  traducir.mockClear();
  const html = renderToStaticMarkup(createElement(ConfiguracionMedia, {
    inicial, ajustes: AJUSTES_INICIALES, cambiar: vi.fn(), cambiarFuentes: vi.fn(),
    fuentes: { sub: "todas", categoria: "todas", orden: "popular", soloVariables: false, variosEstilos: false, texto: "", tamano: 16 },
    vista: "lista", cambiarVista: vi.fn(), apps: [], comprobado: null,
    revisarAhora: vi.fn(), revisando: false, restablecer: vi.fn(),
    extras: [{ valor: "extra", texto: "Otra", centro: "centro adicional", lateral: "lateral adicional" }],
  }));
  expect(html).toContain(centro);
  expect(html).toContain(lateral);
  if (inicial !== "apps") {
    expect(html).not.toContain("apps.dondeTitulo");
    expect(traducir).not.toHaveBeenCalledWith("apps.dondeTitulo");
    expect(traducir).not.toHaveBeenCalledWith("lat.origen");
  }
});
