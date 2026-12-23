/** Fija lo que pinta el formulario de «Tu negocio», lo que llena desde un enlace y lo que manda a guardar. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PrimerArranque } from "@/components/primer-arranque";
import type { NegocioDesdeLink } from "@/lib/negocio-desde-link";
import { pintados, pulsar } from "./ayudas/elementos";
import { empezarPintada, esperar, olvidarEstado } from "./ayudas/estado";

type Props = Parameters<typeof PrimerArranque>[0];
const e = vi.hoisted(() => ({ postJson: vi.fn(), usarMarca: null as unknown }));
vi.mock("react/jsx-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
vi.mock("react/jsx-dev-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
vi.mock("react", async (original) => ({ ...(await original<object>()), useState: (await import("./ayudas/estado")).useStateGuardado }));
vi.mock("@/components/comun", async (original) => ({ ...(await original<object>()), postJson: e.postJson }));
vi.mock("@/components/editor-plantilla", () => ({ MarcaDeWeb: (p: { textoUsar: string; alUsar: unknown }) => { e.usarMarca = p.alUsar; return `[${p.textoUsar}]`; } }));

const alGuardar = vi.fn<Props["alGuardar"]>();
let props: Props;
const pintar = () => {
  empezarPintada();
  pintados.length = 0;
  return renderToStaticMarkup(createElement(PrimerArranque, props));
};
/** Escribe en el campo que cumpla la condición y vuelve a pintar. */
const escribir = (cual: (p: Record<string, unknown>) => boolean, value: string) => {
  const campo = pintados.find((p) => (p.tipo === "input" || p.tipo === "select") && cual(p.props))!;
  (campo.props.onChange as (x: unknown) => void)({ target: { value } });
  return pintar();
};
const NOMBRE = (p: Record<string, unknown>) => p.autoComplete === "organization";
const ENLACE = (p: Record<string, unknown>) => p.maxLength === 300;
const LINK = (p: Record<string, unknown>) => p.id === "link-negocio";
const CIUDAD = (p: Record<string, unknown>) => p.maxLength === 80 && !p.autoComplete;
const COLOR = (p: Record<string, unknown>) => p.type === "color";
const lista = (n: number) => () => { const x = pintados.filter((p) => p.tipo === "select")[n]!.props; return (p: Record<string, unknown>) => p === x; };
/** El botón principal de la pantalla. */
const guardar = () => (pintados.find((p) => p.tipo === "button" && String(p.props.className).includes("boton-primario"))!.props.onClick as () => void)();
const enviarLink = () => {
  const preventDefault = vi.fn();
  (pintados.find((p) => p.tipo === "form")!.props.onSubmit as (x: unknown) => void)({ preventDefault });
  expect(preventDefault).toHaveBeenCalledOnce();
};

const COMPLETO: Props["inicial"] = {
  nombre: "Luna", preset: "belleza", enlace: "luna.test", redes: ["instagram"], colores: { principal: "#112233", secundario: "#445566" },
  logo: "/luna.png", ciudad: "Heredia", idioma: "en", voz: "af_heart", empresa: "casa",
};
const LEIDO = {
  nombre: "Sol", preset: "restaurante", enlace: "sol.test", redes: ["tiktok"], color: "#abcdef", logo: "/sol.png", ciudad: "Cartago", idioma: "pt",
  whatsapp: "wa.me/506", letras: { titulos: "Lora" }, avisos: ["Revisa el nombre"],
} as unknown as NegocioDesdeLink;
const LEIDO_POCO = { enlace: "poco.test", redes: [], avisos: [] } as unknown as NegocioDesdeLink;

beforeEach(() => {
  vi.resetAllMocks();
  olvidarEstado();
  alGuardar.mockResolvedValue(undefined);
  props = { alGuardar };
});

describe("Tu negocio: lo que pinta", () => {
  it.each<[string, Partial<Props>]>([
    ["vacío", { alSaltar: async () => {} }],
    ["editando uno completo", { inicial: COMPLETO, titulo: "Editar Luna", accion: "Guardar", subtitulo: true, alCancelar: () => {}, empresas: [{ id: "casa", nombre: "Casa" }] }],
    ["con el enlace sin poner y un idioma sin voces", { inicial: { nombre: "Luna", preset: "belleza", enlace: "-", idioma: "xx" } }],
  ])("%s", (_, cambios) => {
    Object.assign(props, cambios);
    expect(pintar()).toMatchSnapshot();
  });
});

describe("Tu negocio: guardar", () => {
  it("lo mínimo: recorta los espacios y no manda lo que no se tocó", async () => {
    props.inicial = { preset: "belleza" };
    pintar();
    escribir(NOMBRE, "  Luna ");
    escribir(ENLACE, " luna.test ");
    guardar();
    await esperar();
    expect(alGuardar).toHaveBeenCalledExactlyOnceWith(
      { nombre: "Luna", preset: "belleza", enlace: "luna.test", redes: [], idioma: "es", ciudad: undefined, voz: undefined, logo: undefined, colores: undefined }, undefined);
    expect(alGuardar.mock.calls[0]![0]).not.toHaveProperty("empresa");
  });

  it("uno completo sin tocar nada sale igual que entró", async () => {
    props.inicial = COMPLETO;
    pintar();
    guardar();
    await esperar();
    expect(alGuardar).toHaveBeenCalledExactlyOnceWith(COMPLETO, undefined);
  });

  it("lleva cada ajuste que se cambia; al cambiar el idioma, la voz vuelve a la recomendada", async () => {
    Object.assign(props, { inicial: COMPLETO, empresas: [{ id: "casa", nombre: "Casa" }, { id: "otra", nombre: "Otra" }] });
    pintar();
    escribir(CIUDAD, " Liberia ");
    escribir(COLOR, "#000000");
    escribir(lista(0)(), "otra");
    escribir(lista(1)(), "pt");
    pulsar("TikTok");
    pintar();
    guardar();
    await esperar();
    expect(alGuardar.mock.calls[0]![0]).toMatchSnapshot();
    escribir(lista(2)(), "pf_dora");
    (e.usarMarca as (r: unknown) => void)({ lectura: { marca: { roles: { acento1: "#999999" } } }, logo: { ruta: "/marca.png" } });
    pintar();
    (e.usarMarca as (r: unknown) => void)({ lectura: { marca: { roles: {} } } });
    pulsar("TikTok");
    pintar();
    guardar();
    await esperar();
    expect(alGuardar.mock.calls[1]![0]).toMatchObject({ voz: "pf_dora", logo: "/marca.png", colores: { principal: "#999999", secundario: "#445566" }, redes: ["instagram"] });
  });

  it("mientras guarda apaga los botones; si falla, lo dice y los prende", async () => {
    Object.assign(props, { inicial: COMPLETO, alCancelar: () => {} });
    alGuardar.mockRejectedValueOnce(new Error("disco lleno")).mockRejectedValueOnce("raro");
    pintar();
    guardar();
    expect(pintar()).toMatch(/disabled[^>]*>Cancelar/);
    await esperar();
    const html = pintar();
    expect(html).toContain("disco lleno");
    expect(html).not.toMatch(/disabled[^>]*>Cancelar/);
    guardar();
    await esperar();
    expect(pintar()).toMatch(/No se pudo guardar/i);
  });

  it("saltar por ahora", async () => {
    props.alSaltar = vi.fn(async () => {});
    pintar();
    pulsar("Saltar");
    await esperar();
    expect(props.alSaltar).toHaveBeenCalledOnce();
  });
});

describe("Tu negocio: rellenar desde el enlace", () => {
  const leer = async (d: NegocioDesdeLink) => {
    e.postJson.mockResolvedValue(d);
    pintar();
    escribir(LINK, "https://sol.test");
    enviarLink();
    const leyendo = pintar();
    await esperar();
    return { leyendo, html: pintar() };
  };

  it("sin enlace no lee nada", () => {
    pintar();
    enviarLink();
    escribir(LINK, "   ");
    enviarLink();
    expect(e.postJson).not.toHaveBeenCalled();
  });

  it("mientras lee no vuelve a leer", async () => {
    const { leyendo } = await leer(LEIDO);
    expect(leyendo).toMatchSnapshot();
    expect(e.postJson).toHaveBeenCalledExactlyOnceWith("/api/perfil/analizar", { url: "https://sol.test" });
    let terminar!: (d: NegocioDesdeLink) => void;
    e.postJson.mockReturnValue(new Promise((r) => { terminar = r; }));
    enviarLink();
    pintar();
    enviarLink();
    expect(e.postJson).toHaveBeenCalledTimes(2);
    terminar(LEIDO);
    await esperar();
  });

  it("pone todo lo encontrado, ofrece el WhatsApp y manda la letra al guardar", async () => {
    props.inicial = COMPLETO;
    const { html } = await leer(LEIDO);
    expect(html).toMatchSnapshot();
    pulsar("wa.me/506");
    expect(pintar()).not.toMatch(/<button[^>]*>[^<]*wa\.me\/506/);
    guardar();
    await esperar();
    expect(alGuardar.mock.calls).toMatchSnapshot();
  });

  it("lo que no encuentra se queda como estaba", async () => {
    props.inicial = COMPLETO;
    await leer(LEIDO_POCO);
    guardar();
    await esperar();
    expect(alGuardar.mock.calls[0]![0]).toEqual({ ...COMPLETO, enlace: "poco.test" });
  });

  it("desde vacío dice todo lo que falta", async () => {
    expect((await leer(LEIDO_POCO)).html).toMatchSnapshot();
  });

  it("si no se puede leer, lo dice y no toca lo puesto", async () => {
    e.postJson.mockRejectedValue(new Error("no abre"));
    props.inicial = COMPLETO;
    pintar();
    escribir(LINK, "https://sol.test");
    enviarLink();
    await esperar();
    expect(pintar()).toContain("no abre");
    guardar();
    await esperar();
    expect(alGuardar).toHaveBeenCalledExactlyOnceWith(COMPLETO, undefined);
  });
});
