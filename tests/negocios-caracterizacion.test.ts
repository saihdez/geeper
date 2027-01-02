/** Fija lo que pinta «Mi negocio» en cada estado y lo que hace cada botón. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Negocios } from "@/components/negocios";
import type { ListaNegocios, Negocio } from "@/lib/negocios";
import { PerfilNegocio } from "@/lib/perfil";
import { pintados, pulsar } from "./ayudas/elementos";
import { empezarPintada, esperar, olvidarEstado } from "./ayudas/estado";

type Formulario = Parameters<typeof import("@/components/primer-arranque").PrimerArranque>[0];
type Opciones = { etiqueta: string; opciones: { texto: string; alPulsar: () => void }[] };
const e = vi.hoisted(() => ({
  lista: null as unknown, error: null as string | null, web: false,
  formulario: null as unknown, menus: [] as unknown[], miNegocio: null as unknown, plantillas: null as unknown,
  push: vi.fn(), cambiar: vi.fn(), pedir: vi.fn(), postJson: vi.fn(),
}));
vi.mock("react/jsx-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
vi.mock("react/jsx-dev-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
vi.mock("react", async (original) => ({ ...(await original<object>()), useState: (await import("./ayudas/estado")).useStateGuardado }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: e.push }) }));
vi.mock("@/components/use-negocios", () => ({ useNegocios: () => ({ lista: e.lista, error: e.error }) }));
vi.mock("@/lib/perfil-cliente", () => ({ cambiarNegociosCliente: e.cambiar }));
vi.mock("@/lib/web", async (original) => ({ ...(await original<object>()), get ES_WEB() { return e.web; } }));
vi.mock("@/components/comun", async (original) => ({ ...(await original<object>()), pedir: e.pedir, postJson: e.postJson }));
vi.mock("@/components/primer-arranque", () => ({ PrimerArranque: (p: unknown) => { e.formulario = p; return "[formulario]"; } }));
vi.mock("@/components/menu-opciones", () => ({ MenuOpciones: (p: Opciones) => { e.menus.push(p); return `[${p.etiqueta}: ${p.opciones.map((o) => o.texto).join(", ")}]`; } }));
vi.mock("@/components/mi-negocio", () => ({ MiNegocio: (p: { negocio: Negocio }) => { e.miNegocio = p; return `[mi negocio ${p.negocio.id}]`; } }));
vi.mock("@/components/plantillas", () => ({ Plantillas: (p: unknown) => { e.plantillas = p; return "[estilos]"; } }));

const negocio = (id: string, mas: Partial<Negocio> = {}): Negocio => ({ ...PerfilNegocio.parse({ nombre: id.toUpperCase(), preset: "belleza", enlace: `https://${id}.test/`, creado: "2026-01-02T00:00:00.000Z" }), id, ...mas });
const CASA = negocio("casa");
const HIJO = negocio("hijo", { empresa: "casa", enlace: "-" });
const SOLO = negocio("solo", { logo: "/logo.png" });
const LISTA: ListaNegocios = { activo: "casa", negocios: [CASA, HIJO, SOLO] };

const pintar = (props: Parameters<typeof Negocios>[0] = {}) => {
  empezarPintada();
  pintados.length = 0;
  Object.assign(e, { formulario: null, menus: [], miNegocio: null });
  return renderToStaticMarkup(createElement(Negocios, props));
};
const formulario = () => e.formulario as Formulario;
const elegir = (nombre: string, texto: string) =>
  (e.menus as Opciones[]).find((m) => m.etiqueta.includes(nombre))!.opciones.find((o) => o.texto.includes(texto))!.alPulsar();
const DATOS = { nombre: "Nuevo", preset: "belleza", enlace: "x", redes: [] } as Parameters<Formulario["alGuardar"]>[0];
const LETRAS = { titulos: "Lora", texto: "Inter" } as Parameters<Formulario["alGuardar"]>[1];

beforeEach(() => {
  vi.resetAllMocks();
  olvidarEstado();
  Object.assign(e, { lista: LISTA, error: null, web: false });
  e.cambiar.mockResolvedValue(LISTA);
  e.pedir.mockResolvedValue({ familias: ["Lora"] });
  e.postJson.mockResolvedValue({});
});
afterEach(() => vi.unstubAllGlobals());

describe("Mi negocio: lo que pinta", () => {
  it.each<[string, Partial<typeof e>]>([
    ["cargando", { lista: null }],
    ["no se pudo leer", { lista: null, error: "sin red" }],
    ["sin ninguno", { lista: { activo: null, negocios: [] } }],
    ["marcas con productos", {}],
    ["con un producto en uso", { lista: { ...LISTA, activo: "hijo" } }],
  ])("%s", (_, cambios) => {
    Object.assign(e, cambios);
    expect(pintar()).toMatchSnapshot();
  });

  it("pasa a los estilos lo que pide la dirección", () => {
    pintar({ nuevoEstilo: true, abrirEstilo: "neon" });
    expect(e.plantillas).toEqual({ abrirNueva: true, abrirEstilo: "neon" });
  });
});

describe("Mi negocio: abrir el formulario", () => {
  const props = () => {
    const { titulo, accion, inicial, empresas } = formulario();
    return { titulo, accion, inicial, empresas: empresas?.map((x) => x.id) };
  };
  it("agregar, editar y agregar un producto", () => {
    pintar();
    pulsar("Agregar");
    expect(pintar()).toBe("[formulario]");
    expect(props()).toMatchSnapshot("nuevo");
    formulario().alCancelar!();
    expect(pintar()).toContain("[estilos]");

    pulsar("Editar");
    pintar();
    expect(formulario().inicial).toEqual(SOLO);
    expect(props()).toMatchSnapshot("editar");
    formulario().alCancelar!();

    pintar();
    elegir("SOLO", "producto");
    pintar();
    expect(props()).toMatchSnapshot("producto");
    formulario().alCancelar!();

    pintar();
    (e.miNegocio as { alEditar: () => void }).alEditar();
    pintar();
    expect(formulario().inicial).toEqual(CASA);
  });

  it("con la lista sin leer no ofrece empresas", () => {
    e.lista = null;
    pintar();
    pulsar("Agregar");
    pintar();
    expect(formulario().empresas).toEqual([]);
  });
});

describe("Mi negocio: guardar", () => {
  const abrir = (boton: string) => { pintar(); pulsar(boton); pintar(); };
  const imagen = (negocio: string, valor: object) => ["/api/memoria", { negocio, cambio: { accion: "imagen", imagen: valor } }];

  it("uno nuevo: guarda, pone la letra que Geeper trae en el activo y vuelve a la lista", async () => {
    abrir("Agregar");
    await formulario().alGuardar(DATOS, LETRAS);
    expect(e.cambiar).toHaveBeenCalledExactlyOnceWith({ accion: "guardar", id: undefined, datos: DATOS });
    expect(e.postJson.mock.calls).toEqual([imagen("casa", { titulos: "Lora", texto: undefined })]);
    expect(pintar()).toContain("[estilos]");
  });

  it("uno que ya estaba: la letra va a ése, aunque el activo sea otro", async () => {
    abrir("Editar");
    await formulario().alGuardar(DATOS, LETRAS);
    expect(e.cambiar).toHaveBeenCalledExactlyOnceWith({ accion: "guardar", id: "solo", datos: DATOS });
    expect(e.postJson.mock.calls).toEqual([imagen("solo", { titulos: "Lora", texto: undefined })]);
  });

  it.each<[string, () => void, typeof LETRAS]>([
    ["sin letras leídas", () => {}, undefined],
    ["en la web", () => { e.web = true; }, LETRAS],
    ["sin negocio activo", () => { e.cambiar.mockResolvedValue({ activo: null, negocios: [] }); }, LETRAS],
    ["si Geeper no trae esas letras", () => { e.pedir.mockResolvedValue({ familias: ["Otra"] }); }, LETRAS],
    ["si no se pueden leer las letras", () => { e.pedir.mockRejectedValue(new Error("no")); }, LETRAS],
  ])("no toca la letra %s, y vuelve a la lista", async (_, preparar, letras) => {
    preparar();
    abrir("Agregar");
    await formulario().alGuardar(DATOS, letras);
    expect(e.postJson).not.toHaveBeenCalled();
    expect(pintar()).toContain("[estilos]");
  });

  it("que falle la letra no impide guardar", async () => {
    e.postJson.mockRejectedValue(new Error("no"));
    abrir("Agregar");
    await formulario().alGuardar(DATOS, LETRAS);
    expect(pintar()).toContain("[estilos]");
  });

  it("si no se guarda, el formulario recibe el error y sigue abierto", async () => {
    e.cambiar.mockRejectedValue(new Error("disco lleno"));
    abrir("Agregar");
    await expect(formulario().alGuardar(DATOS, LETRAS)).rejects.toThrow("disco lleno");
    expect(pintar()).toBe("[formulario]");
  });
});

describe("Mi negocio: los botones de cada marca", () => {
  it("usar éste; si falla, lo avisa y el aviso se va al volver a intentar", async () => {
    e.cambiar.mockRejectedValueOnce(new Error("no se pudo"));
    pintar();
    pulsar("Usar");
    await esperar();
    expect(e.cambiar).toHaveBeenLastCalledWith({ accion: "activar", id: "solo" });
    expect(pintar()).toContain("no se pudo");
    pulsar("Usar");
    await esperar();
    expect(pintar()).not.toContain("no se pudo");
  });

  it("marketing abre el de esa marca", () => {
    pintar();
    elegir("HIJO", "arketing");
    expect(e.push).toHaveBeenCalledExactlyOnceWith("/negocios/marketing?negocio=hijo");
  });

  it("borrar pregunta antes", async () => {
    const preguntar = vi.fn(() => false);
    vi.stubGlobal("confirm", preguntar);
    pintar();
    elegir("SOLO", "orrar");
    expect(preguntar).toHaveBeenCalledWith(expect.stringContaining("SOLO"));
    expect(e.cambiar).not.toHaveBeenCalled();
    preguntar.mockReturnValue(true);
    elegir("SOLO", "orrar");
    await esperar();
    expect(e.cambiar).toHaveBeenCalledExactlyOnceWith({ accion: "borrar", id: "solo" });
  });
});
