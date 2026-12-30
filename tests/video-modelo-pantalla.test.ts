/** «Video de modelo», pintada antes de pedir retratos, mientras salen, con uno elegido y si se cortan. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { PaginaVideoModelo } from "@/components/video-modelo";
import { opcionesVideoModelo, RASGOS } from "@/servicios/video-modelo";
import es from "../mensajes/es.json";

const d = vi.hoisted(() => ({ url: "", sondeo: {} as Record<string, object | undefined> }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), useSearchParams: () => new URLSearchParams(d.url) }));
vi.mock("@/components/comun", async (original) => ({ ...(await original<typeof import("@/components/comun")>()), useSondeo: (url: string) => ({ datos: d.sondeo[url] ?? null, error: null }) }));
afterEach(() => vi.unstubAllGlobals());

const aspecto = { genero: "mujer", tema: "sexy", estilo: "hiperreal", rasgos: { ojos: "verdes" } };
function pintar(vistas: object | null, avance?: object, avatares: object[] = []) {
  vi.stubGlobal("localStorage", { getItem: () => JSON.stringify(vistas) });
  d.sondeo = { "/api/video-modelo": opcionesVideoModelo(), "/api/avatares": { avatares }, "/api/avatares/propuestas?propuesta=p&trabajo=t": avance };
  return renderToStaticMarkup(createElement(PaginaVideoModelo));
}
const tomas = [1, 2, 3, 4].map((numero) => ({ numero, url: `/api/archivos/toma-${numero}.png` }));

it("cada rasgo y cada valor tiene su texto", () => {
  for (const [r, valores] of Object.entries(RASGOS)) {
    expect(Object.keys(es.videoModelo.rasgos[r as keyof typeof RASGOS])).toEqual(["titulo", ...Object.keys(valores)]);
  }
});

it("sin retratos se pueden pedir, y el video también se puede crear sin elegir", () => {
  const html = pintar(null);
  expect(html).toContain("Ver 4 opciones");
  expect(html).toContain("Geeper crea a la persona por ti");
  expect(html).toMatch(/<button class="boton boton-primario">Crear el video/);
});

it("mientras salen se ve el avance y no se piden más", () => {
  const html = pintar({ propuesta: "p", trabajo: "t", aspecto }, { estado: "pendiente", etapa: "", progreso: 0, tomas: [] });
  expect(html).toContain("En la fila");
  expect(html).toMatch(/disabled="">Ver otras 4/);
});

it("al volver a la página siguen los retratos, los rasgos y la opción elegida", () => {
  const html = pintar({ propuesta: "p", trabajo: "t", aspecto, toma: 2 }, { estado: "hecho", etapa: "", progreso: 1, tomas });
  expect(html.match(/name="retrato"/g)).toHaveLength(4);
  expect(html).toMatch(/name="retrato"[^>]*checked=""\/><img src="[^"]*toma-2\.png"/);
  expect(html).toContain("El video se hace con la opción 2.");
  expect(html).toContain('<option value="verdes" selected="">Verdes');
});

it("si los retratos se cortan, lo dice y deja pedir otros", () => {
  const html = pintar({ propuesta: "p", trabajo: "t", aspecto }, { estado: "interrumpido", etapa: "", progreso: 0, tomas: [] });
  expect(html).toContain("No salieron los retratos");
  expect(html).toMatch(/class="boton">Ver otras 4/);
});

it("con alguien que ya posó sólo se elige el tema; quien no puede posar no aparece", () => {
  const avatares = [{ id: "ana-1", nombre: "Ana", retrato: "/a.png", posa: true }, { id: "leo-1", nombre: "Leo", retrato: "/l.png", posa: false }];
  expect(pintar(null, undefined, avatares)).toMatch(/aria-pressed="true"[^>]*>Una persona nueva/);
  d.url = "avatar=ana-1";
  const html = pintar(null, undefined, avatares);
  d.url = "";
  expect(html).toMatch(/aria-pressed="true"[^>]*><img src="\/a\.png"/);
  expect(html).toContain("El video se hace con Ana.");
  expect(html).toContain('name="tema"');
  expect(html).not.toMatch(/name="genero"|Ver 4 opciones|\/l\.png/);
});
