/** Lo que se ve de un diagnóstico: la nota y su cambio, los videos del canal y lo que salió bien o no se pudo mirar. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { Diagnostico, Revision, VideoCanal } from "@/lib/diagnostico/tipos";

vi.mock("@/components/selector-modelo", () => ({ SelectorModelo: () => null }));
vi.mock("@/components/usar-datos", () => ({ UsarDatos: () => null }));

const { ResultadoDiagnostico } = await import("@/components/diagnostico-resultado");

beforeAll(() => { vi.useFakeTimers({ now: new Date("2026-12-24T12:00:00Z") }); });
afterAll(() => { vi.useRealTimers(); });

const rev = (id: string, area: Revision["area"], veredicto: Revision["veredicto"]): Revision => ({ id, area, peso: 2, veredicto, valores: { n: 1, total: 3 }, pruebas: ["una prueba"] });
const video = (id: string, vistas: number, veces: number | null) => ({ id, titulo: `Video ${id}`, segundos: 65, vistas, veces, miniatura: null }) as unknown as VideoCanal;
const base = (d: Partial<Diagnostico>) => ({ id: "a", nombre: "Panadería Sol", enlace: "https://sol.example", creado: "2026-12-24T10:00:00Z", estado: "listo", revisiones: [], ...d }) as Diagnostico;
const pintar = (d: Diagnostico, anterior?: Diagnostico) =>
  renderToStaticMarkup(createElement(ResultadoDiagnostico, { d, anterior, ocupado: false, recargar: async () => {}, borrar: async () => {} }));

it("un canal: nota que sube, los cuatro mejores y los cuatro más vistos, y las listas plegadas", () => {
  const resultado = { nota: 72, areas: [{ id: "reparten", nota: 40 }, { id: "clic", nota: null }], primero: "reparten" } as Diagnostico["resultado"];
  const videos = [...[1, 5, 3, 2, 4].map((n) => video(`m${n}`, 10, n)), ...[10, 50, 30, 20, 40].map((n) => video(`c${n}`, n, null))];
  const html = pintar(
    base({ tipo: "canal", resultado, canal: { suscriptores: 1200, mediana: 300, comparados: 5, videos }, revisiones: [rev("ritmo", "reparten", "mal"), rev("capitulos", "reparten", "bien"), rev("saludo", "quedan", "sinDatos")] }),
    // La interfaz muestra la hora local del visitante. Fijamos las 4 en cualquier zona.
    base({ tipo: "canal", creado: new Date(2026, 11, 22, 4).toISOString(), resultado: { ...resultado, nota: 60 } }),
  );
  expect([...html.matchAll(/>Video (\w+)</g)].map((m) => m[1])).toEqual(["m5", "m4", "m3", "m2", "c50", "c40", "c30", "c20"]);
  expect(html).toMatchSnapshot();
});

it("una web sin nota ni nada que mostrar no deja secciones vacías", () => {
  const html = pintar(base({ tipo: "web", resultado: { nota: null, areas: [], primero: null } }));
  expect(html.match(/<details/g)).toHaveLength(1); // sólo las cuentas
  expect(html).toMatchSnapshot();
});
