/** Fija lo que pinta «Quitar o cambiar el fondo» en cada estado y lo que pide al servidor (refactor de QuitarFondo). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { QuitarFondo } from "@/components/quitar-fondo";
import { pintados, pulsar } from "./ayudas/elementos";

const e = vi.hoisted(() => ({
  /** Valor inicial de cada useState de QuitarFondo, en orden: imagen, fondo, color, otra, texto, enviando, aviso. */
  estados: [] as unknown[],
  estudio: {} as Record<string, unknown>,
  pedirEstudio: vi.fn(), recargar: vi.fn(async () => {}),
}));
vi.mock("react/jsx-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
vi.mock("react/jsx-dev-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return { ...react, useState: (inicial: unknown) => react.useState(e.estados.length ? e.estados.shift() : inicial) };
});
vi.mock("@/components/estudio-comun", async (original) => ({
  ...(await original<typeof import("@/components/estudio-comun")>()),
  useEstudio: () => e.estudio,
  pedirEstudio: e.pedirEstudio,
}));

const imagen = (token: string) => ({ token, nombre: `Foto ${token}`, ancho: 10, alto: 10, creado: "2024-03-01T12:00:00.000Z", origen: "subida", motor: null });
const LISTO = { fondo: true, fondoModeloBajado: true, wan2gp: true, retoque: true, imagen: true };
interface Estado { imagen?: unknown; fondo?: string; color?: string; otra?: unknown; texto?: string; enviando?: boolean; aviso?: unknown; listo?: object | null; error?: string }

function pintar({ imagen: i = imagen("a"), fondo = "quitar", color = "#ffffff", otra = null, texto = "", enviando = false, aviso = null, listo = LISTO, error }: Estado = {}) {
  e.estados = [i, fondo, color, otra, texto, enviando, aviso];
  e.estudio = { datos: listo && { listo, trabajos: [] }, error: error ?? null, recargar: e.recargar };
  pintados.length = 0;
  return renderToStaticMarkup(createElement(QuitarFondo));
}

beforeEach(() => {
  vi.clearAllMocks();
  e.pedirEstudio.mockResolvedValue("t1");
});

describe("QuitarFondo: lo que pinta", () => {
  const casos: [string, Estado][] = [
    ["sin foto", { imagen: null }],
    ["sin foto y sin leer", { imagen: null, listo: null, error: "sin red" }],
    ["sin foto pero con fondo elegido", { imagen: null, fondo: "imagen" }],
    ["quitar", {}],
    ["quitar, aún sin datos", { listo: null }],
    ["quitar la primera vez", { listo: { ...LISTO, fondoModeloBajado: false } }],
    ["quitar sin preparar", { listo: { ...LISTO, fondo: false } }],
    ["enviando", { enviando: true }],
    ["color", { fondo: "color", color: "#ff0000" }],
    ["otra imagen sin elegir", { fondo: "imagen" }],
    ["otra imagen elegida", { fondo: "imagen", otra: imagen("b") }],
    ["describir vacío", { fondo: "describir", texto: "  " }],
    ["describir", { fondo: "describir", texto: "una playa" }],
    ["describir sin datos", { fondo: "describir", texto: "una playa", listo: null }],
    ["describir sin el programa", { fondo: "describir", texto: "una playa", listo: { ...LISTO, wan2gp: false, fondo: false } }],
    ["describir la primera vez", { fondo: "describir", texto: "una playa", listo: { ...LISTO, retoque: false, fondoModeloBajado: false } }],
    ["pedido", { aviso: { tipo: "ok", texto: "Listo" } }],
    ["falló", { aviso: { tipo: "error", texto: "No se pudo" } }],
  ];
  it.each(casos)("%s", (_, estado) => {
    expect(pintar(estado)).toMatchSnapshot();
  });
});

describe("QuitarFondo: lo que pide", () => {
  const casos: [string, Estado, string, unknown][] = [
    ["quitar", {}, "Quitar el fondo", undefined],
    ["color", { fondo: "color", color: "#ff0000" }, "Cambiar el fondo", { tipo: "color", color: "#ff0000" }],
    ["otra imagen", { fondo: "imagen", otra: imagen("b") }, "Cambiar el fondo", { tipo: "imagen", imagen: "b" }],
    ["describir", { fondo: "describir", texto: "una playa" }, "Cambiar el fondo", { tipo: "describir", texto: "una playa" }],
  ];
  it.each(casos)("%s", async (_, estado, boton, poner) => {
    pintar(estado);
    pulsar(boton);
    await vi.waitFor(() => expect(e.recargar).toHaveBeenCalledOnce());
    expect(e.pedirEstudio.mock.calls).toEqual([[{ herramienta: "fondo", imagen: "a", poner }]]);
  });

  it("si falla, no recarga ni deja un error suelto", async () => {
    e.pedirEstudio.mockRejectedValue(new Error("sin red"));
    pintar();
    pulsar("Quitar el fondo");
    await new Promise((r) => setTimeout(r, 0));
    expect(e.recargar).not.toHaveBeenCalled();
  });
});
