/** Fija qué pantalla de ShadyAI abre cada sección, con qué propiedades y a dónde llevan sus acciones. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Shady } from "@/components/shady";
import { empezarPintada, esperar, olvidarEstado } from "./ayudas/estado";

type Props = Record<string, unknown>;
const e = vi.hoisted(() => {
  const vistas: Record<string, Record<string, unknown>> = {};
  return {
    vistas, efectos: [] as (() => unknown)[], recargar: vi.fn(), prepararCambio: vi.fn(),
    /** Una pantalla de mentira que anota lo que recibe. */
    doble: (nombre: string) => (props: Record<string, unknown>) => { vistas[nombre] = props; return `[${nombre}]`; },
  };
});
vi.mock("react", async (original) => ({
  ...(await original<object>()), useState: (await import("./ayudas/estado")).useStateGuardado,
  useEffect: (f: () => unknown) => { e.efectos.push(f); },
  useSyncExternalStore: (_avisar: unknown, leer: () => unknown) => leer(),
}));
vi.mock("next-intl", async (original) => ({ ...(await original<object>()), useLocale: () => "es", useTranslations: () => Object.assign((c: string) => c, { rich: (c: string) => c }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/i18n/datos", () => ({ useFraseDatos: () => (x: string) => x }));
vi.mock("@/components/shady-packs", () => ({ VistaPacks: e.doble("packs") }));
vi.mock("@/components/shady-imagenes", () => ({ VistaImagenes: e.doble("imagenes"), ImagenDeTrabajo: () => null, pedirImagen: vi.fn() }));
vi.mock("@/components/shady-sites", () => ({ VistaSites: e.doble("sites"), crearSite: vi.fn() }));
vi.mock("@/components/shady-entregas", () => ({ VistaEntregas: e.doble("entregas") }));
vi.mock("@/components/shady-programadas", () => ({ VistaProgramadas: e.doble("programadas") }));
vi.mock("@/components/shady-proyectos", () => ({ VistaProyectos: e.doble("proyectos"), useProyectos: () => ({ proyectos: [], recargar: e.recargar }), tomarProyectoNuevo: () => undefined, elegirProyectoNuevo: vi.fn(), contextoProyecto: vi.fn() }));
vi.mock("@/components/shady-aprendido", () => ({ VistaAprendido: e.doble("aprendido") }));
vi.mock("@/components/shady-seguridad", () => ({ VistaSeguridad: e.doble("seguridad") }));
vi.mock("@/components/shady-visor", () => ({ VisorArchify: e.doble("visor") }));
vi.mock("@/components/shady-mapas", () => ({ VistaMapas: e.doble("mapas"), prepararCambio: e.prepararCambio, useCambioPreparado: () => null }));
vi.mock("@/components/shady-tarea", () => ({ DetalleTarea: e.doble("tarea"), pedidoConArchivo: vi.fn() }));
vi.mock("@/components/shady-historial", () => ({
  VistaPlugins: e.doble("plugins"), BarraShady: e.doble("barra"), elementosHistorial: () => [],
  useHistorial: () => ({ charlas: [], tareas: [], marcas: {}, recargar: e.recargar }),
}));
vi.mock("@/components/shady-compositor", () => ({ Compositor: ({ id }: { id: string }) => `[compositor ${id}]`, AdjuntarArchivo: () => null, MedidorContexto: () => null, PastillaAgentes: () => null }));
vi.mock("@/components/shady-contexto", () => ({ useContextoShady: () => ({ ajustes: null, datos: {}, limpiar: vi.fn() }) }));

const ESTADO = { repos: ["geeper"], modelos: [], nube: true, local: true, claude: true, version: 9999 };
const pintar = () => {
  empezarPintada();
  for (const k of Object.keys(e.vistas)) delete e.vistas[k];
  e.efectos.length = 0;
  return renderToStaticMarkup(createElement(Shady));
};
/** Abre ShadyAI con esa vista guardada, con el servicio encendido o sin que haya respondido. */
async function abrir(vista: object, encendido = true) {
  olvidarEstado();
  vi.stubGlobal("sessionStorage", { getItem: () => JSON.stringify(vista), setItem: guardar });
  vi.stubGlobal("fetch", vi.fn(async () => encendido ? { ok: true, status: 200, json: async () => ESTADO } : new Promise(() => {})));
  pintar();
  for (const f of [...e.efectos]) f();
  await esperar();
  return pintar();
}
const guardar = vi.fn();
const props = (nombre: string) => e.vistas[nombre]!;
const llamar = (p: Props, nombre: string, ...datos: unknown[]) => (p[nombre] as (...d: unknown[]) => unknown)(...datos);
const ultimaVista = () => JSON.parse(guardar.mock.lastCall![1] as string) as unknown;

beforeEach(() => {
  vi.stubGlobal("window", Object.assign(new EventTarget(), { location: { search: "" } }));
  vi.stubGlobal("location", { hostname: "localhost" });
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
  guardar.mockReset();
  e.recargar.mockReset();
  e.prepararCambio.mockReset();
});
afterEach(() => { vi.unstubAllGlobals(); });

it.each(["packs", "plugins", "imagenes", "sites", "entregas", "programadas", "proyectos", "seguridad", "aprendido", "mapas"])("abre «%s» aunque el servicio no haya respondido", async (tipo) => {
  expect(await abrir({ tipo, id: "x1" }, false)).toContain(`[${tipo}]`);
  if (!["packs", "plugins", "entregas", "aprendido"].includes(tipo)) expect(props(tipo).id).toBe("x1");
  expect(Object.keys(e.vistas).sort()).toEqual(["barra", tipo].sort());
});

it("la conversación, el cambio y la nueva esperan a que el servicio responda", async () => {
  for (const vista of [{ tipo: "charla", id: "c1" }, { tipo: "tarea", id: "t1" }, { tipo: "nueva" }]) {
    expect(await abrir(vista, false)).not.toMatch(/compositor|\[tarea\]/);
  }
  expect(await abrir({ tipo: "charla", id: "c1" })).toContain("[compositor shady-texto]");
  expect(await abrir({ tipo: "nueva" })).toContain("[compositor shady-texto]");
  expect(await abrir({ tipo: "tarea", id: "t1" })).toContain("[tarea]");
  expect(props("tarea")).toMatchObject({ id: "t1", estadoMotor: ESTADO });
});

it.each([
  [200, { motor: "auto", mensajes: [{ rol: "persona", texto: "Hola de nuevo" }] }, "Hola de nuevo"],
  [404, { error: "Conversación perdida" }, 'role="alert">Conversación perdida'],
] as const)("al abrir una charla muestra la respuesta %i y mantiene el compositor", async (status, datos, esperado) => {
  expect(await abrir({ tipo: "charla", id: "c1" })).toContain("abriendo");
  vi.stubGlobal("fetch", vi.fn(async (url: string) => url.endsWith("/charlas/c1")
    ? { ok: status === 200, status, json: async () => datos }
    : { ok: true, status: 200, json: async () => ESTADO }));
  for (const f of [...e.efectos]) f();
  await esperar();
  const html = pintar();
  expect(html).not.toContain("abriendo");
  expect(html).toContain(esperado);
  expect(html).toContain("[compositor shady-texto]");
});

it("un enlace a un cambio lo abre en vez de lo último guardado; uno con otra forma no cuenta", async () => {
  window.location.search = "?tarea=t7";
  expect(await abrir({ tipo: "mapas" })).toContain("[tarea]");
  expect(props("tarea").id).toBe("t7");
  window.location.search = "?tarea=../t7";
  expect(await abrir({ tipo: "mapas" })).toContain("[mapas]");
});

it("un cambio abierto lleva al tablero, a su continuación y actualiza el historial", async () => {
  await abrir({ tipo: "tarea", id: "t1" });
  llamar(props("tarea"), "irTablero");
  expect(ultimaVista()).toEqual({ tipo: "entregas" });
  llamar(props("tarea"), "alContinuar", { id: "t2" });
  expect(ultimaVista()).toEqual({ tipo: "tarea", id: "t2" });
  llamar(props("tarea"), "alCambiar");
  expect(e.recargar).toHaveBeenCalledOnce();
});

it.each(["seguridad", "mapas"])("pedir un cambio desde «%s» lo deja preparado en «Cambiar un repo»", async (tipo) => {
  await abrir({ tipo });
  llamar(props(tipo), "pedirCambio", "geeper", "arregla esto");
  expect(e.prepararCambio).toHaveBeenCalledWith("geeper", "arregla esto");
  expect(ultimaVista()).toEqual({ tipo: "nueva" });
  expect(pintar()).toContain("[compositor shady-pedido]");
});

it("crear una guía desde los packs sólo se ofrece en esta PC", async () => {
  await abrir({ tipo: "packs" });
  llamar(props("packs"), "crearGuia", "una guía");
  expect(e.prepararCambio).toHaveBeenCalledWith("esta-pc", "una guía");
  expect(ultimaVista()).toEqual({ tipo: "nueva" });
  vi.stubGlobal("location", { hostname: "geeper.example" });
  await abrir({ tipo: "packs" });
  expect(props("packs").crearGuia).toBeUndefined();
});

it("los mapas abren el visor, vuelven a la lista y arreglan sólo con el servicio encendido", async () => {
  const visor = { repo: "geeper" };
  expect(await abrir({ tipo: "mapas", id: "geeper", visor })).toContain("[visor]");
  expect(props("visor").visor).toEqual(visor);
  llamar(props("visor"), "volver");
  expect(ultimaVista()).toEqual({ tipo: "mapas", id: "geeper" });

  await abrir({ tipo: "mapas" }, false);
  expect(props("mapas").arreglar).toBeUndefined();
  await abrir({ tipo: "mapas" });
  const boton = llamar(props("mapas"), "arreglar", { repo: "geeper" }) as { props: Props };
  expect(boton.props).toMatchObject({ repo: "geeper", estado: ESTADO });
  llamar(boton.props, "alEmpezar", "t9");
  expect(ultimaVista()).toEqual({ tipo: "tarea", id: "t9" });
  expect(e.recargar).toHaveBeenCalledOnce();
  llamar(props("mapas"), "alCambiarRepos");
  expect(e.recargar).toHaveBeenCalledTimes(2);
});
