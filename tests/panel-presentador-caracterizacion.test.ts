/** Fija lo que pinta «Presentador» en cada estado (antes de partir el componente en piezas). */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const panel = vi.hoisted(() => ({ abrir: false }));
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return { ...react, useState(valor: unknown) {
    if (panel.abrir && valor === false) {
      panel.abrir = false;
      valor = true;
    }
    return react.useState(valor);
  } };
});
vi.mock("@/components/selector-modelo", () => ({ SelectorModelo: () => null }));

const sondeo = vi.hoisted(() => ({ datos: null as unknown, av: null as unknown }));
vi.mock("@/components/comun", async (o) => ({
  ...(await o<typeof import("@/components/comun")>()),
  useSondeo: (url: string) => ({ datos: url.endsWith("/avatar") ? sondeo.av : sondeo.datos, recargar: async () => {}, error: null }),
}));

import { PanelPresentador } from "@/components/panel-presentador";

const avatar = (id: string, voz: unknown = { motor: "kokoro", voz: "ef_dora", nombre: "Dora" }) => ({ id, nombre: `Ava ${id}`, retrato: `/r/${id}.png`, voz });
const base = () => ({
  wan2gp: { listo: true, falta: null, instalando: false },
  avatares: [avatar("a1"), avatar("a2", null)],
  formato: "9:16", plataformas: undefined, zonas: [],
  vozVideo: { motor: "kokoro", voz: "kokoro:ef_dora", idioma: "es" },
  maxSegundos: 60,
  calidades: [{ id: "normal", nombre: "Normal", categoria: "Rápido", minutos: 3 }, { id: "alta", nombre: "Alta", categoria: "Lento", minutos: 9 }],
  estado: { burbuja: false, escenas: [], viejoBurbuja: false, avatar: null as string | null },
  marcoActual: null,
  plan: { modo: "burbuja", escenas: [], segundos: 42, resolucion: "720p", notas: ["Nota uno"], avisos: ["Aviso uno"] },
  error: null,
  trabajos: [] as unknown[],
});
const props = { proyectoId: "p1", escenas: [], ocupado: false, alCambiar: () => {}, usarVoz: async () => {} };
function ver(abierto = true) {
  panel.abrir = abierto;
  return renderToStaticMarkup(createElement(PanelPresentador, props));
}

describe("PanelPresentador (caracterización)", () => {
  beforeEach(() => { sondeo.datos = null; sondeo.av = null; });

  it("cerrado y sin datos", () => expect(ver(false)).toMatchSnapshot());
  it("abierto cargando", () => expect(ver()).toMatchSnapshot());
  it("sin Wan2GP", () => { sondeo.datos = { ...base(), wan2gp: { listo: false, falta: "x", instalando: false } }; expect(ver()).toMatchSnapshot(); });
  it("sin avatares", () => { sondeo.datos = { ...base(), avatares: [] }; expect(ver()).toMatchSnapshot(); });
  it("nuevo, con plan", () => { sondeo.datos = base(); expect(ver()).toMatchSnapshot(); });
  it("sin plan y con error", () => { sondeo.datos = { ...base(), plan: null, error: "Falla X" }; expect(ver()).toMatchSnapshot(); });
  it("avatar elegido sin voz", () => { const d = base(); d.estado.avatar = "a2"; sondeo.datos = d; expect(ver()).toMatchSnapshot(); });
  it("avatar con otra voz", () => { sondeo.datos = { ...base(), vozVideo: { motor: "kokoro", voz: "kokoro:otra", idioma: "es" } }; expect(ver()).toMatchSnapshot(); });
  it("burbuja ya puesta (se puede mover)", () => {
    const d = base(); d.estado = { burbuja: true, escenas: [], viejoBurbuja: false, avatar: "a1" };
    sondeo.datos = { ...d, marcoActual: { esquina: "abajo-derecha", forma: "circulo", tamano: 0.34 } };
    expect(ver()).toMatchSnapshot();
  });
  it("burbuja vieja y puesta sin marco", () => {
    const d = base(); d.estado = { burbuja: true, escenas: [], viejoBurbuja: true, avatar: "a1" };
    sondeo.datos = d;
    expect(ver()).toMatchSnapshot();
  });
  it("trabajo en curso y en espera", () => {
    sondeo.datos = { ...base(), trabajos: [{ id: "t1", estado: "corriendo", etapa: "Cuadro 3", progreso: 0.4 }] };
    expect(ver()).toMatchSnapshot();
    sondeo.datos = { ...base(), trabajos: [{ id: "t1", estado: "pendiente", etapa: "", progreso: 0 }] };
    expect(ver()).toMatchSnapshot();
  });
  it("trabajo del streamer", () => {
    sondeo.datos = base();
    sondeo.av = { trabajos: [{ id: "t9", tipo: "avatar.streamer", estado: "corriendo", etapa: "", progreso: 0.1 }] };
    expect(ver()).toMatchSnapshot();
  });
  it("sin plan no se puede poner", () => {
    sondeo.datos = { ...base(), plan: null };
    expect(ver()).toContain("disabled");
  });
});
