/** Fija lo que pinta «Mis videos» en cada estado y lo que pide al servidor (refactor de ListaProyectos). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ListaProyectos } from "@/components/lista-proyectos";
import { pintados, pulsar } from "./ayudas/elementos";
import { empezarPintada, esperar, olvidarEstado } from "./ayudas/estado";

const d = vi.hoisted(() => ({
  datos: undefined as object | undefined, error: null as string | null, recargar: vi.fn(),
  perfil: null as object | null, cargando: false, recordado: null as boolean | null,
  semana: true, estudio: true, pedir: vi.fn(),
}));
vi.mock("react/jsx-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
vi.mock("react/jsx-dev-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  useState: (await import("./ayudas/estado")).useStateGuardado,
  useSyncExternalStore: (_: unknown, leer: () => unknown) => leer(),
}));
vi.mock("@/components/comun", async (original) => ({
  ...(await original<typeof import("@/components/comun")>()),
  pedir: d.pedir, useSondeo: () => ({ datos: d.datos, error: d.error, recargar: d.recargar }),
}));
vi.mock("@/lib/recuerdo", async (original) => ({ ...(await original<object>()), useRecordado: () => d.recordado, recordar: vi.fn() }));
vi.mock("@/components/use-perfil", () => ({ usePerfil: () => ({ perfil: d.perfil, cargando: d.cargando, guardar: vi.fn() }) }));
vi.mock("@/components/use-negocios", () => ({ useNegocios: () => ({ lista: null, error: "sin lista" }) }));
vi.mock("@/components/tu-semana", () => ({ useSemana: () => ({ listo: d.semana }), TuSemana: () => "[semana]" }));
vi.mock("@/components/aviso-estudio", () => ({ useEstudio: () => ({ listo: d.estudio }), AvisoEstudio: () => "[estudio]" }));
vi.mock("@/components/primer-arranque", () => ({
  PrimerArranque: (p: { subtitulo?: boolean; alSaltar?: unknown }) => `[arranque${p.subtitulo ? " subtitulo" : ""}${p.alSaltar ? " saltar" : ""}]`,
  PrimerVideo: () => "[primer video]",
}));

const video = (id: string, extra: object = {}) => ({
  id, slug: id, nombre: `Video ${id}`, tema: "", formato: "9:16", plantilla: "x", estado: "renderizado", versionActual: 1,
  creado: "2026-03-01T12:00:00.000Z", lote: null, renders: [], trabajos: [], ...extra,
});
const trabajo = (estado: string) => ({ trabajos: [{ tipo: "render", estado, etapa: "Uniendo escenas", progreso: 0.4 }] });
const PERFIL = { nombre: "Taller" };
const almacen = new Map<string, string>();

function pintar() {
  empezarPintada();
  pintados.length = 0;
  return renderToStaticMarkup(createElement(ListaProyectos));
}

beforeEach(() => {
  vi.clearAllMocks();
  olvidarEstado();
  almacen.clear();
  Object.assign(d, { datos: { proyectos: [video("a")] }, error: null, perfil: PERFIL, cargando: false, recordado: null, semana: true, estudio: true });
  d.pedir.mockResolvedValue({});
  vi.stubGlobal("confirm", vi.fn(() => true));
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("window", {
    localStorage: { getItem: (k: string) => almacen.get(k) ?? null, setItem: (k: string, v: string) => almacen.set(k, v) },
    addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("ListaProyectos: lo que pinta", () => {
  const casos: [string, Partial<typeof d>][] = [
    ["cargando", { datos: undefined }],
    ["falló la lista", { datos: undefined, error: "sin red" }],
    ["falta la semana", { semana: false }],
    ["falta el estudio", { estudio: false }],
    ["instalación nueva", { datos: { proyectos: [] }, perfil: null }],
    ["sin videos y con perfil", { datos: { proyectos: [] } }],
    ["sin videos, sin perfil y con papelera", { datos: { proyectos: [], papelera: [{ id: "z", nombre: "Viejo" }] }, perfil: null }],
    ["con videos y sin perfil", { perfil: null }],
    ["perfil cargando, recordado sin perfil", { perfil: null, cargando: true, recordado: true }],
    ["perfil cargando, sin recuerdo", { perfil: null, cargando: true }],
    ["videos en cada estado", { datos: { proyectos: [
      video("corriendo", trabajo("corriendo")), video("pendiente", trabajo("pendiente")), video("fallido", trabajo("fallido")),
      video("interrumpido", trabajo("interrumpido")), video("listo", trabajo("listo")),
      video("aprobado", { formato: "16:9", lote: { nombre: "Lote 1" }, negocio: "Taller", renders: [{ estado: "aprobado", ruta: "", creado: "" }] }),
      video("raro", { formato: "4:5", renders: [{ estado: "otro", ruta: "", creado: "" }] }),
    ] } }],
  ];
  it.each(casos)("%s", (_, estado) => {
    Object.assign(d, estado);
    expect(pintar()).toMatchSnapshot();
  });

  it("marcar un video lo resalta", () => {
    pintar();
    const casilla = pintados.find((p) => p.tipo === "input" && p.props.type === "checkbox")!;
    (casilla.props.onChange as (e: object) => void)({ target: { checked: true } });
    expect(pintar()).toContain("ring-2 ring-acento");
  });
});

describe("ListaProyectos: lo que hace", () => {
  it("elimina, avisa y lo quita al instante", async () => {
    d.datos = { proyectos: [video("a"), video("b")] };
    pintar();
    pulsar("Eliminar"); // el último: «b»
    expect(pintar()).toContain("Eliminando");
    await esperar();
    expect(d.pedir.mock.calls).toEqual([["/api/proyectos/b", { method: "DELETE" }]]);
    const html = pintar();
    expect(html).not.toContain("/proyectos/b");
    expect(html).toContain("/proyectos/a");
    expect(html).toMatch(/role="status">[^<]*Video b/);
  });

  it("si no se confirma, no pide nada", () => {
    vi.stubGlobal("confirm", () => false);
    pintar();
    pulsar("Eliminar");
    expect(d.pedir).not.toHaveBeenCalled();
  });

  it("si falla al eliminar, el video sigue y se dice por qué", async () => {
    d.pedir.mockRejectedValue(new Error("está en uso"));
    pintar();
    pulsar("Eliminar");
    await esperar();
    const html = pintar();
    expect(html).toContain("está en uso");
    expect(html).toContain("/proyectos/a");
    expect(html).not.toContain("Eliminando");
  });

  it("restaura desde la papelera, y si falla lo dice", async () => {
    d.datos = { proyectos: [video("a")], papelera: [{ id: "z", nombre: "Viejo" }] };
    pintar();
    pulsar("Restaurar");
    await esperar();
    expect(d.pedir.mock.calls).toEqual([["/api/proyectos/z", { method: "PATCH", body: JSON.stringify({ accion: "restaurar" }) }]]);
    expect(d.recargar).toHaveBeenCalledOnce();
    expect(pintar()).toMatch(/role="status">[^<]*Viejo/);
    d.pedir.mockRejectedValue(new Error("sin red"));
    pulsar("Restaurar");
    await esperar();
    expect(pintar()).toContain("sin red");
    expect(d.recargar).toHaveBeenCalledOnce();
  });

  it("«Completa tu negocio» se abre o se deja para después", () => {
    d.perfil = null;
    pintar();
    pulsar("Ahora no");
    expect(window.dispatchEvent).toHaveBeenCalledOnce();
    expect(pintar()).not.toContain("Ahora no");
    almacen.clear();
    pintar();
    (pintados.find((p) => p.tipo === "button" && p.props.className === "boton boton-primario")!.props.onClick as () => void)();
    expect(pintar()).toContain("[arranque subtitulo]");
  });
});
