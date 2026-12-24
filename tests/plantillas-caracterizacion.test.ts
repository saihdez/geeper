/** Fija lo que pinta «Identidades» en cada estado y lo que hace cada botón. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { Plantillas } from "@/components/plantillas";
import { pintados, pulsar } from "./ayudas/elementos";
import { empezarPintada, esperar, olvidarEstado } from "./ayudas/estado";

type Menu = { etiqueta: string; opciones: { texto: string; alPulsar: () => void }[] };
const e = vi.hoisted(() => ({
  datos: null as unknown, error: null as string | null, web: false, menus: [] as unknown[],
  leer: vi.fn(), pedir: vi.fn(), postJson: vi.fn(),
}));
vi.mock("react/jsx-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
vi.mock("react/jsx-dev-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
vi.mock("react", async (original) => ({ ...(await original<object>()), useState: (await import("./ayudas/estado")).useStateGuardado }));
vi.mock("@/lib/web", async (original) => ({ ...(await original<object>()), get ES_WEB() { return e.web; } }));
vi.mock("@/components/use-negocios", () => ({ useNegocios: () => ({ lista: { negocios: [{ nombre: "Panadería", identidad: "neon" }] } }) }));
vi.mock("@/components/use-perfil", () => ({ usePerfil: () => ({ perfil: null }) }));
vi.mock("@/components/comun", async (original) => ({
  ...(await original<object>()), pedir: e.pedir, postJson: e.postJson, useSondeo: () => ({ datos: e.datos, recargar: e.leer, error: e.error }),
}));
vi.mock("@/components/menu-opciones", () => ({ MenuOpciones: (p: Menu) => { e.menus.push(p); return `[${p.etiqueta}]`; } }));
vi.mock("@/components/apariencia-plantilla", () => ({ AparienciaPlantilla: (p: { slug: string }) => `[color ${p.slug}]` }));
vi.mock("@/components/editor-plantilla", () => ({
  EditorPlantilla: (p: { fila: { slug: string } }) => `[editor ${p.fila.slug}]`, EstilosDePartida: () => "[estilos]", MarcaDeWeb: () => "[web]",
}));

const fila = (slug: string, mas = {}) => ({
  slug, nombre: slug.toUpperCase(), usos: 0, logoRuta: null, negocio: null,
  datos: { descripcion: "", tipografia: { titulos: "Lora" }, colores: { acento1: "#111111", acento2: "#222222", activa: "#333333", tinta: "#444444" } }, ...mas,
});
const DATOS = {
  plantillas: [fila("neon"), fila("sol", { usos: 2 }), fila("ajena", { negocio: "n1" }), fila("negocio-viejo"), fila("negocio-usado", { usos: 1 })],
  papelera: [{ slug: "borrada", nombre: "Borrada" }],
};
const pintar = (props: Parameters<typeof Plantillas>[0] = {}) => {
  empezarPintada();
  pintados.length = 0;
  e.menus = [];
  return renderToStaticMarkup(createElement(Plantillas, props));
};
/** Pulsa la opción `n` (color, duplicar, eliminar) del menú de «neon» y vuelve a pintar. */
const elegir = (texto: RegExp) => {
  (e.menus as Menu[])[0]!.opciones.find((o) => texto.test(o.texto))!.alPulsar();
  return pintar();
};

beforeEach(() => {
  vi.resetAllMocks();
  olvidarEstado();
  Object.assign(e, { datos: DATOS, error: null, web: false });
  vi.stubGlobal("window", { dispatchEvent: vi.fn(), location: { hash: "" } });
});

it.each<[string, Partial<typeof e>, Parameters<typeof Plantillas>[0]]>([
  ["cargando", { datos: null }, {}],
  ["sin conexión", { datos: null, error: "sin red" }, {}],
  ["vacía", { datos: { plantillas: [] } }, {}],
  ["con papelera", {}, {}],
  ["en la web, todas", { web: true }, {}],
  ["nueva identidad", {}, { abrirNueva: true }],
  ["una abierta", {}, { abrirEstilo: "sol" }],
])("pinta: %s", (_, cambios, props) => {
  Object.assign(e, cambios);
  expect(pintar(props)).toMatchSnapshot();
});

it("«Editar» abre, oculta sin desmontar y vuelve a mostrar", () => {
  pintar({ abrirEstilo: "neon" });
  pulsar("Ocultar");
  expect(pintar()).toContain('<div hidden="">[editor neon]');
  (pintados.find((p) => p.tipo === "button" && p.props["aria-expanded"] === false)!.props.onClick as () => void)();
  expect(pintar()).toContain("<div>[editor neon]");
});

it("color y editor no se abren a la vez, y el color se cierra al repetir", () => {
  pintar({ abrirEstilo: "neon" });
  const con = elegir(/color/i);
  expect(con).toContain("[color neon]");
  expect(con).not.toContain("[editor neon]");
  expect(con).toMatchSnapshot();
  expect(elegir(/color/i)).not.toContain("[color neon]");
});

it("eliminar pide confirmación, avisa de los cambios y borra", async () => {
  pintar({ abrirEstilo: "neon" });
  expect(elegir(/eliminar/i)).toMatchSnapshot();
  const escape = pintados.find((p) => p.props.onKeyDown)!.props.onKeyDown as (e: { key: string }) => void;
  escape({ key: "a" });
  expect(pintar()).toContain("boton-peligro");
  escape({ key: "Escape" });
  expect(pintar()).not.toContain("boton-peligro");
  elegir(/eliminar/i);
  pulsar("Eliminar");
  await esperar();
  expect(e.pedir).toHaveBeenCalledWith("/api/plantillas/neon", { method: "DELETE" });
  expect(e.leer).toHaveBeenCalledOnce();
  expect(pintar()).not.toContain("[editor neon]");
});

it("restaura desde la papelera y muestra el fallo si no se pudo", async () => {
  e.pedir.mockRejectedValue(new Error("no se pudo"));
  pintar();
  pulsar("Restaurar");
  await esperar();
  expect(e.pedir.mock.calls[0]![1]).toMatchObject({ method: "PATCH" });
  expect(pintar()).toContain("no se pudo");
});

it("duplicar propone un nombre, no deja enviarlo vacío y abre la copia", async () => {
  e.postJson.mockResolvedValue({ plantilla: { slug: "sol" } });
  pintar();
  expect(elegir(/duplicar/i)).toMatchSnapshot();
  const campo = () => pintados.find((p) => p.tipo === "input")!.props.onChange as (e: unknown) => void;
  campo()({ target: { value: " " } });
  expect(pintar()).toMatch(/type="submit"[^>]* disabled/);
  campo()({ target: { value: "Otra" } });
  pintar();
  (pintados.find((p) => p.tipo === "form")!.props.onSubmit as (e: unknown) => void)({ preventDefault: vi.fn() });
  await esperar();
  expect(e.postJson).toHaveBeenCalledWith("/api/plantillas", { nombre: "Otra", base: "neon" });
  const final = pintar();
  expect(final).toContain("[editor sol]");
  expect(final).not.toContain("<form");
});
