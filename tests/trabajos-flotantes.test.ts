/** El recuadro de tareas: lo que está en marcha arriba, cada una con sus botones y con un nombre propio. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { ordenarTareas, TrabajosFlotantes } from "@/components/trabajos-flotantes";
import { TIPOS } from "@/lib/cola";
import en from "../mensajes/en.json";
import es from "../mensajes/es.json";

const d = vi.hoisted(() => ({ trabajos: [] as object[] }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({}) }));
vi.mock("@/components/comun", async (original) => ({ ...(await original<object>()), useSondeo: () => ({ datos: { ahora: 0, workerVivo: true, trabajos: d.trabajos }, error: null }) }));

const tarea = (estado: string, tipo = "accion.crear", mas = {}) => ({ id: `${estado}-${tipo}`, tipo, motor: "mpt", estado, etapa: "", progreso: 0.4, error: null, iniciado: null, proyecto: null, soloAMano: false, ...mas });
const pintar = (...trabajos: object[]) => {
  d.trabajos = trabajos;
  return renderToStaticMarkup(createElement(TrabajosFlotantes));
};

it("todo trabajo tiene su nombre en los dos idiomas", () => {
  for (const m of [es, en]) for (const tipo of Object.keys(TIPOS)) {
    const [a, b] = tipo.split(".") as [string, string];
    expect((m.trabajos.tipos as Record<string, Record<string, string>>)[a]?.[b], tipo).toBeTruthy();
  }
});

it("primero lo que está en marcha, luego lo pausado, la fila, lo que se cortó y lo hecho", () => {
  const estados = ["hecho", "fallido", "pendiente", "corriendo", "pausado"].map((estado) => ({ estado }));
  expect(ordenarTareas(estados).map((t) => t.estado)).toEqual(["corriendo", "pausado", "pendiente", "fallido", "hecho"]);
});

it("cada estado ofrece lo suyo", () => {
  const corriendo = pintar(tarea("corriendo"));
  expect(corriendo).toContain(">Pausar<");
  expect(corriendo).toContain(">Detener<");
  expect(corriendo).toContain('role="progressbar"');
  const pausado = pintar(tarea("pausado"));
  expect(pausado).toContain(">Reanudar<");
  expect(pausado).not.toContain(">Pausar<");
  for (const estado of ["fallido", "interrumpido", "cancelado"]) expect(pintar(tarea(estado))).toContain(">Volver a intentar<");
  expect(pintar(tarea("hecho"))).not.toMatch(/>(Pausar|Detener|Volver a intentar)</);
  const unaVez = pintar(tarea("corriendo", "brag.crear", { soloAMano: true })) + pintar(tarea("fallido", "brag.crear", { soloAMano: true }));
  expect(unaVez).toContain(">Detener<");
  expect(unaVez).not.toMatch(/>(Pausar|Volver a intentar)</);
});

it("en la fila dice a quién espera y no muestra una barra", () => {
  const html = pintar(tarea("pendiente", "modelo.crear"), tarea("corriendo"));
  expect(html).toContain("empieza después de «Filmando tu escena de acción»");
  expect(html).toContain("1 en marcha · 1 en la fila");
  expect(html.match(/role="progressbar"/g)).toHaveLength(1);
  // Lo de otra fila no lo frena.
  expect(pintar(tarea("pendiente", "voz.regenerar", { motor: "voz" }), tarea("corriendo"))).not.toContain("empieza después");
});

it("achicado, dice qué terminó y lleva ahí", () => {
  vi.stubGlobal("window", {});
  vi.stubGlobal("localStorage", { getItem: () => "0" });
  const proyecto = { id: "p1", nombre: "Mi video" };
  expect(pintar(tarea("hecho", "voz.regenerar", { proyecto }))).toMatch(/href="\/proyectos\/p1"[^>]*>.*Mi video/);
  expect(pintar(tarea("cancelado", "voz.regenerar", { proyecto }))).not.toContain("Mi video");
  vi.unstubAllGlobals();
});

it("calcula cuánto falta por lo que lleva, y no inventa cuando apenas empieza", async () => {
  const { segundosQueFaltan } = await import("@/components/trabajos-flotantes");
  const iniciado = new Date(0).toISOString();
  expect(segundosQueFaltan({ iniciado, progreso: 0.75 }, 600_000)).toBe(200);
  expect(segundosQueFaltan({ iniciado, progreso: 0.02 }, 600_000)).toBeNull();
  expect(segundosQueFaltan({ iniciado: null, progreso: 0.5 }, 600_000)).toBeNull();
});
