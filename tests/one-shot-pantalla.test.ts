/** «One-shot», pintada al entrar: dos textos vacíos, vertical y 5 s ya elegidos, y la música opcional. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { PaginaOneShot } from "@/components/one-shot";
import { Pastillas } from "@/components/video-modelo";
import { ANIMOS } from "@/lib/animos-musica";
import { empezarPintada, olvidarEstado } from "./ayudas/estado";
import es from "../mensajes/es.json";

const d = vi.hoisted(() => ({ url: "", datos: null as object | null }));
vi.mock("react", async (original) => ({ ...(await original<object>()), useState: (await import("./ayudas/estado")).useStateGuardado }));
vi.mock("@/components/video-modelo", async (original) => {
  const real = await original<typeof import("@/components/video-modelo")>();
  return { ...real, Pastillas: vi.fn(real.Pastillas) };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({}), useSearchParams: () => new URLSearchParams(d.url) }));
vi.mock("@/components/comun", async (original) => ({ ...(await original<typeof import("@/components/comun")>()), useSondeo: () => ({ datos: d.datos, error: null }) }));
beforeEach(() => { olvidarEstado(); vi.mocked(Pastillas).mockClear(); d.url = ""; d.datos = null; });

it("al entrar pide los dos textos y trae lo demás elegido", () => {
  const html = renderToStaticMarkup(createElement(PaginaOneShot));
  expect(html.match(/<textarea/g)).toHaveLength(2);
  expect(html.match(/checked=""/g)).toHaveLength(2);
  expect(html).toMatch(/checked=""\/>Vertical 9:16/);
  expect(html).toMatch(/checked=""\/>5 segundos/);
  for (const largo of ["1 minuto", "3 minutos", "5 minutos", "10 minutos", "Otra duración"]) expect(html).toContain(`/>${largo}<`);
  expect(html).toContain('<option value="" selected="">Sin música');
  expect(html).toMatch(/<button class="boton boton-primario" disabled=""[^>]*>Crear el clip/);
  expect(html).toContain("qué se ve y cómo se mueve");
});

it("cada ánimo de la música tiene su texto", () => {
  expect(Object.keys(es.oneShot.animos)).toEqual(Object.keys(ANIMOS));
});

it("ofrece los avatares inventados y trae elegido el de la dirección; el de una foto no aparece", () => {
  d.url = "avatar=sofia-1";
  d.datos = { avatares: [{ id: "sofia-1", nombre: "Sofía", retrato: "/s.png", origen: "descripcion" }, { id: "yo-1", nombre: "Yo", retrato: "/y.png", origen: "foto" }] };
  const html = renderToStaticMarkup(createElement(PaginaOneShot));
  expect(html).toMatch(/aria-pressed="true"[^>]*><img src="\/s\.png"/);
  expect(html).toContain("¿Dónde está Sofía y qué lleva puesto?");
  expect(html).not.toContain("/y.png");
});

it("avisa según la duración y propone dos minutos al elegir otra", () => {
  function pintar() {
    empezarPintada();
    return renderToStaticMarkup(createElement(PaginaOneShot));
  }
  expect(pintar()).not.toContain(es.oneShot.largo);
  const { elegir: elegirDuracion } = vi.mocked(Pastillas).mock.calls.find(([p]) => p.nombre === "segundos")![0];
  elegirDuracion(10);
  const corto = pintar();
  expect(corto).toContain(es.oneShot.largo);
  expect(corto).not.toContain(es.oneShot.muyLargo);
  elegirDuracion(60);
  const minuto = pintar();
  expect(minuto).toContain(es.oneShot.muyLargo);
  expect(minuto).not.toContain(es.oneShot.porTramos);
  elegirDuracion(0);
  const otra = pintar();
  expect(otra).toMatch(/id="one-shot-min"[^>]*value="2"/);
  expect(otra).toContain(es.oneShot.porTramos);
});
