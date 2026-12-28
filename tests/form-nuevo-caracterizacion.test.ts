/** Fija lo que pinta el formulario de «Nuevo video» en cada estado y lo que envía. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { FormNuevo } from "@/components/form-nuevo";
import { ESTILO_INICIAL } from "@/lib/presets";
import { pintados, pulsar } from "./ayudas/elementos";
import { empezarPintada, esperar, olvidarEstado } from "./ayudas/estado";

const e = vi.hoisted(() => ({ tema: "", negocio: false, avatar: "", avanzado: false, plantillas: undefined as unknown, avatares: [] as unknown[], push: vi.fn(), postJson: vi.fn() }));
vi.mock("react/jsx-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
vi.mock("react/jsx-dev-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
vi.mock("react", async (original) => ({ ...(await original<object>()), useState: (await import("./ayudas/estado")).useStateGuardado }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: e.push }), useSearchParams: () => new URLSearchParams({ ...(e.tema && { tema: e.tema }), ...(e.negocio && { negocio: "1" }), ...(e.avatar && { avatar: e.avatar }) }) }));
vi.mock("@/components/comun", async (original) => ({
  ...(await original<object>()), postJson: e.postJson,
  useSondeo: (url: string) => ({ datos: url === "/api/plantillas" ? e.plantillas && { plantillas: e.plantillas } : { avatares: e.avatares } }),
}));
vi.mock("@/components/use-perfil", () => ({ usePerfil: () => ({ perfil: null }) }));
vi.mock("@/components/use-modo", () => ({ useModoAvanzado: () => [e.avanzado] }));
vi.mock("@/components/use-memoria", () => ({ useMemoria: () => ({ datos: null, cambiar: vi.fn() }) }));
vi.mock("@/components/ideas-tema", () => ({ IdeasTema: () => "[ideas]" }));
vi.mock("@/components/selector-modelo", () => ({ SelectorModelo: (p: { tarea: string }) => `[modelo ${p.tarea}]` }));
vi.mock("@/components/sugerencias-busqueda", async (original) => ({ ...(await original<object>()), SugerenciasBusqueda: () => "[sugerencias]" }));
vi.mock("@/components/panel-setup", () => ({ PanelSetup: () => "[setup]" }));
vi.mock("@/components/tabla-videos", () => ({ TablaVideos: () => "[tabla]" }));
vi.mock("@/components/usar-datos", () => ({ UsarDatos: (p: { plantilla: string }) => `[datos ${p.plantilla}]` }));
vi.mock("@/components/mis-ideas", () => ({ MisIdeas: () => "[mis ideas]", GuardarIdea: () => "[guardar]" }));
vi.mock("@/components/selector-voz-nuevo", () => ({ SelectorVozNuevo: (p: { idioma: string }) => `[voz ${p.idioma}]` }));

const plantilla = (slug: string, negocio: string | null = null) => ({ slug, nombre: slug, negocio, datos: { descripcion: `De ${slug}`, voz: { idioma: "en" } } });
const pintar = () => {
  empezarPintada();
  pintados.length = 0;
  return renderToStaticMarkup(createElement(FormNuevo));
};
const escribir = (id: string, value: string) => {
  (pintados.find((p) => p.props.id === id)!.props.onChange as (e: unknown) => void)({ target: { value } });
  return pintar();
};
const enviar = async () => {
  (pintados.find((p) => p.tipo === "form")!.props.onSubmit as (e: unknown) => void)({ preventDefault: vi.fn() });
  await esperar();
};

beforeEach(() => {
  vi.resetAllMocks();
  olvidarEstado();
  Object.assign(e, { tema: "", negocio: false, avatar: "", avanzado: false, plantillas: [plantilla(ESTILO_INICIAL), plantilla("mia", "n1")], avatares: [] });
});

it.each<[string, Partial<typeof e>]>([
  ["sin tema", {}],
  ["con un tema", { tema: "Café" }],
  ["con varios temas", { tema: "Café\nTé" }],
  ["avanzado", { tema: "Café", avanzado: true }],
  ["para el negocio", { tema: "Café", negocio: true }],
  ["cargando las identidades", { negocio: true, plantillas: undefined }],
  ["sin identidades propias", { negocio: true, tema: "Café", plantillas: [] }],
])("pinta: %s", (_, cambios) => {
  Object.assign(e, cambios);
  expect(pintar()).toMatchSnapshot();
});

it.each([
  [[plantilla("mia", "n1"), plantilla("otra")], "otra"],
  [[plantilla("mia", "n1")], ""],
  [[plantilla("otra"), plantilla(ESTILO_INICIAL)], ESTILO_INICIAL],
])("si la elegida no existe usa la de partida, una suelta o ninguna (%#)", (plantillas, esperada) => {
  Object.assign(e, { negocio: true, plantillas });
  expect(pintar()).toContain(`[datos ${esperada}]`);
});

it("con avatar no pide voz", () => {
  Object.assign(e, { negocio: true, avatares: [{ id: "a", nombre: "Ada", retrato: "/a.png" }] });
  expect(pintar()).toContain("[voz en]");
  pulsar("Ada");
  expect(pintar()).not.toContain("[voz en]");
});

it("desde Avatares llega con el avatar puesto y se puede quitar", () => {
  Object.assign(e, { avatar: "a", avatares: [{ id: "a", nombre: "Ada", retrato: "/a.png" }] });
  expect(pintar()).toContain("Presenta Ada");
  pulsar("Quitar");
  expect(pintar()).not.toContain("Presenta Ada");
});

it("al importar valida el código y oculta lo que no aplica", () => {
  Object.assign(e, { tema: "Café", avanzado: true });
  pintar();
  expect(escribir("mpt", "malo")).toMatchSnapshot();
  expect(escribir("mpt", "c721927b-353e-4dce-9bbb-8ce7d33ed5f2")).toMatchSnapshot();
});

it("envía, abre el video y, si falla, deja reintentar", async () => {
  e.tema = "Café";
  pintar();
  e.postJson.mockRejectedValueOnce(new Error("sin espacio"));
  await enviar();
  expect(pintar()).toContain("sin espacio");
  e.postJson.mockResolvedValue({ proyectos: [{ id: "p1" }] });
  await enviar();
  expect(e.postJson.mock.lastCall).toMatchSnapshot();
  expect(e.push).toHaveBeenCalledWith("/proyectos/p1");
  expect(pintar()).toMatch(/disabled=""[^>]*>[^<]*…?<\/button>/);
});

it("permite elegir un clip aunque sugiera narrar y volver al modo automático", () => {
  e.tema = "Atardecer en la playa";
  pintar();
  pulsar("Sin voz");
  expect(pintar()).toContain("Clip sin sonido");
  expect(escribir("temas", "Un documental del mar")).toContain("Clip sin sonido");
  pulsar("Volver a automático");
  expect(pintar()).toContain("Video narrado");
});

it("exige aceptar el ajuste de duración de un clip", () => {
  e.tema = "Clip de 30 segundos";
  expect(pintar()).toContain("Pediste 30 s");
  expect(pintados.some(p => p.tipo === "input" && p.props.type === "checkbox" && p.props.required)).toBe(true);
});

it("detiene el envío hasta resolver dos indicaciones de voz opuestas", async () => {
  e.tema = "Clip con narración pero sin voz";
  expect(pintar()).toContain("¿Cuál prefieres?");
  await enviar();
  expect(e.postJson).not.toHaveBeenCalled();
  pulsar("Hacerlo con voz");
  expect(pintar()).toContain("Video narrado");
});
