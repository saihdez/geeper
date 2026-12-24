/** Fija lo que pinta «Mapas de código» (la lista, el detalle de un repo y sus diagramas) y lo que hace cada botón. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VistaMapas } from "@/components/shady-mapas";
import type { EstadoMapas, Hallazgo, RepoMapa } from "@/servicios/shady/mapas";
import { pintados, pulsar } from "./ayudas/elementos";
import { empezarPintada, esperar, olvidarEstado } from "./ayudas/estado";

const e = vi.hoisted(() => ({
  datos: null as unknown, error: null as string | null, efectos: [] as (() => void)[],
  recargar: vi.fn(), pedir: vi.fn(), postJson: vi.fn(), ir: vi.fn(), pedirCambio: vi.fn(), arreglar: vi.fn(),
}));
vi.mock("react/jsx-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
vi.mock("react/jsx-dev-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
vi.mock("react", async (original) => ({
  ...(await original<object>()), useState: (await import("./ayudas/estado")).useStateGuardado,
  useEffect: (f: () => void) => { e.efectos.push(f); },
}));
vi.mock("next-intl", async (original) => {
  const m = await original<typeof import("next-intl")>();
  const es = (await import("../src/i18n/mensajes-es")).default;
  return {
    ...m, useLocale: () => "es",
    useTranslations: (namespace?: string) => m.createTranslator({ locale: "es", messages: es, namespace: namespace as never }),
    useFormatter: () => m.createFormatter({ locale: "es", timeZone: "UTC" }),
  };
});
vi.mock("@/components/comun", async (original) => ({
  ...(await original<object>()), pedir: e.pedir, postJson: e.postJson,
  useSondeo: () => ({ datos: e.datos, error: e.error, recargar: e.recargar }),
}));
vi.mock("@/components/shady-repos", () => ({ AdministrarRepos: () => "[repos]" }));

const hallazgo = (id: string, mas: Partial<Hallazgo> = {}): Hallazgo => ({ id, tipo: "otro", nivel: "warning", texto: `original ${id}`, ...mas });
const FUNCION = hallazgo("f", { tipo: "funcion-compleja", archivo: "src/f.ts", linea: 10, funcion: "g", complejidad: 40, lineas: 90 });
const CICLO = hallazgo("c", { tipo: "ciclo-archivos", nivel: "error", archivo: "a.ts", ruta: ["a.ts", "b.ts"] });
const SIN_LINEA = hallazgo("s", { nivel: "info", archivo: "y.ts" });
const SIN_ARCHIVO = hallazgo("m", { tipo: "centro", modulo: "src-lib", dependientes: 12, dependencias: 0 });
const mapa = (principales: Hallazgo[], error = 0, warning = 0): RepoMapa["mapa"] =>
  ({ fecha: "2026-12-23T10:00:00.000Z", conteos: { error, warning, info: 0 }, porTipo: {}, principales });
const repo = (mas: Partial<RepoMapa> = {}): RepoMapa => ({ repo: "demo", mapa: null, pagina: false, trabajando: false, diagramas: [], ...mas });
const CON_TODO = repo({
  mapa: mapa([CICLO, FUNCION, SIN_LINEA, SIN_ARCHIVO], 1, 2), pagina: true,
  tamano: { fecha: "2026-12-23", tokens: 1200, pruebas: 10, mayores: [["src/f.ts", 900]], antes: { fecha: "2026-12-16", tokens: 1000 } },
});

const pintar = (r: RepoMapa, { instalado = true, arreglar = true } = {}) => {
  empezarPintada();
  pintados.length = 0;
  e.efectos.length = 0;
  e.datos = { instalado, repos: [r] } satisfies EstadoMapas;
  return renderToStaticMarkup(createElement(VistaMapas, {
    id: "demo", ir: e.ir, pedirCambio: e.pedirCambio, alCambiarRepos: () => {}, ...(arreglar ? { arreglar: e.arreglar } : {}),
  }));
};
const pintarLista = (datos: EstadoMapas | null, id?: string) => {
  empezarPintada();
  pintados.length = 0;
  e.datos = datos;
  return renderToStaticMarkup(createElement(VistaMapas, { id, ir: e.ir, pedirCambio: e.pedirCambio, alCambiarRepos: () => {} }));
};
const campo = () => pintados.findLast((p) => p.tipo === "textarea")!.props as {
  value: string; disabled: boolean; onChange: (ev: unknown) => void; onKeyDown: (ev: unknown) => void;
};
const enviar = () => (pintados.findLast((p) => p.tipo === "form")!.props.onSubmit as (ev: unknown) => Promise<void>)({ preventDefault: () => {} });
const correrEfectos = () => e.efectos.forEach((f) => f());

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-23T13:00:00Z"), toFake: ["Date", "setInterval", "clearInterval"] });
  vi.resetAllMocks();
  olvidarEstado();
  e.error = null;
  e.postJson.mockResolvedValue({});
  e.arreglar.mockReturnValue("[arreglar]");
});
afterEach(() => vi.useRealTimers());

describe("Detalle de un repo: lo que pinta", () => {
  it.each<[string, RepoMapa, Parameters<typeof pintar>[1]?]>([
    ["sin mapa", repo()],
    ["sin Archify", repo(), { instalado: false }],
    ["trabajando", { ...CON_TODO, trabajando: true }],
    ["con error", repo({ error: "no se pudo" })],
    ["sin hallazgos", repo({ mapa: mapa([]), pagina: true })],
    ["con hallazgos y tamaño", CON_TODO],
    ["con hallazgos, sin «Arreglar todo»", CON_TODO, { arreglar: false }],
  ])("%s", (_, r, op) => {
    expect(pintar(r, op)).toMatchSnapshot();
  });
});

describe("Detalle de un repo: lo que hace", () => {
  it.each<[string, RepoMapa, boolean, number]>([
    ["sin mapa, lo pide una vez", repo(), true, 1],
    ["sin Archify, no", repo(), false, 0],
    ["si ya trabaja, no", repo({ trabajando: true }), true, 0],
    ["si falló, no", repo({ error: "x" }), true, 0],
    ["con mapa, no", CON_TODO, true, 0],
  ])("al abrirlo: %s", (_, r, instalado, veces) => {
    pintar(r, { instalado });
    correrEfectos();
    correrEfectos();
    expect(e.postJson).toHaveBeenCalledTimes(veces);
    if (veces) expect(e.postJson).toHaveBeenCalledWith("/api/shady/mapas/demo", {});
  });

  it("abre el mapa y pide el arreglo de un hallazgo", () => {
    pintar(CON_TODO);
    pulsar("Mapa completo");
    expect(e.ir).toHaveBeenCalledWith({ tipo: "mapas", id: "demo", visor: { repo: "demo", vista: "completo" } });
    pulsar("Pídeselo a ShadyAI");
    expect(e.pedirCambio.mock.calls).toMatchSnapshot();
  });

  async function pedidoDe(r: RepoMapa) {
    pintar(r);
    pulsar("Arreglar todo");
    expect(pintar(r)).toContain("[arreglar]");
    expect(pintados.some((p) => p.tipo === "button" && p.props.children === "Arreglar todo")).toBe(false);
    return e.arreglar.mock.lastCall![0] as { repo: string; armarPedido: () => Promise<string>; cerrar: () => void };
  }

  it("arma «Arreglar todo» con la lista completa del servicio y se cierra", async () => {
    e.pedir.mockResolvedValue({ pendientes: [CICLO, FUNCION, SIN_ARCHIVO] });
    const p = await pedidoDe(CON_TODO);
    expect(await p.armarPedido()).toMatchSnapshot();
    expect(e.pedir).toHaveBeenCalledWith("/api/shady/mapas/demo/pendientes");
    p.cerrar();
    await esperar();
    expect(pintar(CON_TODO)).not.toContain("[arreglar]");
  });

  it("si el servicio no la da, usa lo más importante y avisa cuántos faltan", async () => {
    e.pedir.mockRejectedValue(new Error("404"));
    const p = await pedidoDe({ ...CON_TODO, mapa: mapa([CICLO, FUNCION, SIN_LINEA], 2, 5) });
    expect(await p.armarPedido()).toMatchSnapshot();
  });
});

describe("Lista de repos", () => {
  const LISTA: EstadoMapas = { instalado: true, repos: [CON_TODO, repo({ repo: "otro", trabajando: true })] };
  it.each<[string, EstadoMapas | null, string?, string?]>([
    ["cargando", null],
    ["sin conexión", null, undefined, "sin red"],
    ["con repos", LISTA],
    ["sin Archify", { ...LISTA, instalado: false }],
    ["un repo que ya no está", LISTA, "borrado"],
  ])("pinta: %s", (_, datos, id, error) => {
    e.error = error ?? null;
    expect(pintarLista(datos, id)).toMatchSnapshot();
  });

  it("abre un repo, su mapa y lo actualiza; si falla, lo dice", async () => {
    const uno = { ...LISTA, repos: [CON_TODO] };
    pintarLista(uno);
    pulsar("Ver detalle");
    pulsar("Ver mapa");
    expect(e.ir.mock.calls).toEqual([[{ tipo: "mapas", id: "demo" }], [{ tipo: "mapas", id: undefined, visor: { repo: "demo", vista: "completo" } }]]);
    e.postJson.mockRejectedValue(new Error("ocupado"));
    pulsar("Actualizar mapa");
    await esperar();
    expect(e.postJson).toHaveBeenCalledWith("/api/shady/mapas/demo", {});
    expect(e.recargar).toHaveBeenCalledOnce();
    expect(pintarLista(uno)).toContain("ocupado");
  });
});

describe("Diagramas", () => {
  const CREADO = "2026-12-23T12:00:00.000Z";
  const CON_DIAGRAMAS = { ...CON_TODO, diagramas: [
    { id: "1", pregunta: "¿Cómo entra?", estado: "listo" as const, creado: CREADO, resumen: "Así" },
    { id: "2", pregunta: "¿Y sale?", estado: "error" as const, creado: CREADO, error: "no pudo" },
    { id: "3", pregunta: "¿Y vuelve?", estado: "trabajando" as const, creado: CREADO },
  ] };

  it("pinta cada estado y abre el que está listo", () => {
    expect(pintar(CON_DIAGRAMAS)).toMatchSnapshot();
    pulsar("Ver diagrama");
    expect(e.ir).toHaveBeenCalledWith({ tipo: "mapas", id: "demo", visor: { repo: "demo", vista: "completo", diagrama: "1" } });
  });

  it("pide el diagrama, vacía el campo y recarga", async () => {
    pintar(CON_TODO);
    campo().onChange({ target: { value: "  ¿Cómo funciona?  " } });
    pintar(CON_TODO);
    expect(campo().value).toBe("  ¿Cómo funciona?  ");
    await enviar();
    expect(e.postJson).toHaveBeenCalledWith("/api/shady/mapas/demo/diagramas", { pregunta: "¿Cómo funciona?", idioma: "es" });
    expect(e.recargar).toHaveBeenCalledOnce();
    pintar(CON_TODO);
    expect(campo()).toMatchObject({ value: "", disabled: false });
  });

  it("con Ctrl+Enter también, no con dos letras; si falla, lo dice y conserva el texto", async () => {
    pintar(CON_TODO);
    campo().onChange({ target: { value: "ab" } });
    pintar(CON_TODO);
    await enviar();
    expect(e.postJson).not.toHaveBeenCalled();
    campo().onChange({ target: { value: "abc" } });
    pintar(CON_TODO);
    e.postJson.mockRejectedValue(new Error("sin modelo"));
    campo().onKeyDown({ key: "Enter", ctrlKey: true });
    await esperar();
    expect(pintar(CON_TODO)).toContain("sin modelo");
    expect(campo().value).toBe("abc");
  });
});
