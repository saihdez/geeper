/** Fija lo que pinta el tablero de issues y PR, lo que hace cada filtro y cuándo vuelve a leer GitHub. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VistaGithub } from "@/components/shady-github";
import type { Elemento, Github } from "@/servicios/shady/github";
import { pintados, pulsar } from "./ayudas/elementos";
import { empezarPintada, esperar, olvidarEstado } from "./ayudas/estado";

const e = vi.hoisted(() => ({ efectos: [] as (() => () => void)[], fetch: vi.fn() }));
vi.mock("react/jsx-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
vi.mock("react/jsx-dev-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
vi.mock("react", async (original) => ({
  ...(await original<object>()), useState: (await import("./ayudas/estado")).useStateGuardado,
  useEffect: (f: () => () => void) => { e.efectos.push(f); },
}));
vi.mock("next-intl", async (original) => {
  const m = await original<typeof import("next-intl")>();
  const es = (await import("../src/i18n/mensajes-es")).default;
  return {
    ...m, useLocale: () => "es",
    useTranslations: (namespace?: string) => m.createTranslator({ locale: "es", messages: es, namespace: namespace as never }),
  };
});

vi.mock("@/components/shady-pr", async (original) => ({
  ...(await original<object>()), VistaPr: ({ elemento: x }: { elemento: Elemento }) => `[pr ${x.numero}]`,
}));

const AHORA = Date.parse("2026-12-23T12:00:00Z");
const elemento = (numero: number, mas: Partial<Elemento> = {}): Elemento =>
  ({ producto: "geeper", repo: "saihdez/geeper", numero, titulo: `Tema ${numero}`, pr: false, columna: "issue", autor: "ana", actualizado: AHORA, ...mas });
const DATOS: Github = {
  consultado: AHORA, fallos: [],
  productos: [
    { producto: "farol", nombre: "Farol", repo: "dimerso-global/farol" },
    { producto: "booka", nombre: "Booka", repo: "dimerso-global/booka" }, { producto: "delfin", nombre: "Delfín", repo: "dimerso-global/delfin" },
    { producto: "rumbo", nombre: "Rumbo", repo: "dimerso-global/rumbo" }, { producto: "geeper", nombre: "Geeper", repo: "saihdez/geeper" },
  ],
  elementos: [
    elemento(1), elemento(2, { producto: "farol", autor: "" }),
    elemento(3, { pr: true, columna: "borrador" }), elemento(4, { pr: true, columna: "revision", titulo: "Arregla el Audio" }),
    elemento(5, { pr: true, columna: "fusionado" }), elemento(6, { columna: "cerrado" }), elemento(7, { pr: true, columna: "cerrado" }),
  ],
};

const pintar = () => {
  empezarPintada();
  pintados.length = 0;
  e.efectos.length = 0;
  return renderToStaticMarkup(createElement(VistaGithub));
};
const responder = (datos: Github) => e.fetch.mockResolvedValue({ ok: true, status: 200, json: async () => datos });
/** Abre la pantalla y espera la primera lectura. Devuelve cómo cerrarla. */
const abrir = async () => {
  pintar();
  const cerrar = e.efectos[0]!();
  await esperar();
  return cerrar;
};
const cambiar = (tipo: "input" | "select", etiqueta: string, value: string) => {
  const campo = pintados.findLast((p) => p.tipo === tipo && p.props["aria-label"] === etiqueta)!;
  (campo.props.onChange as (ev: unknown) => void)({ target: { value } });
  return pintar();
};
const FLUJO = ["sky", "slate", "indigo", "slate", "sky", "emerald", "violet", "rose"];
const numeros = (html: string) => [...html.matchAll(/(?:PR|Issue) #(\d+)/g)].map((m) => Number(m[1]));
const columnasDe = (html: string) => [...html.matchAll(/rounded-full bg-(\w+)-400/g)].map((m) => m[1]);
const cuentas = (html: string) => [...html.matchAll(/text-xs tabular-nums text-tenue">(\d+)</g)].map((m) => Number(m[1]));

const oyentes = new Map<string, () => void>();
const documento = { hidden: false, addEventListener: (n: string, f: () => void) => oyentes.set(n, f), removeEventListener: (n: string) => oyentes.delete(n) };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  vi.stubGlobal("fetch", e.fetch);
  vi.stubGlobal("document", documento);
  documento.hidden = false;
  oyentes.clear();
  e.fetch.mockReset();
  olvidarEstado();
  responder(DATOS);
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("leer GitHub", () => {
  it("avisa que carga y, sin datos, no muestra filtros", () => {
    const html = pintar();
    expect(html).toContain('role="status"');
    expect(html).not.toContain("<select");
  });

  it("si falla, distingue «sólo en la PC» de un error y conserva lo que ya había", async () => {
    e.fetch.mockResolvedValue({ ok: false, status: 403 });
    await abrir();
    const soloPc = pintar();
    e.fetch.mockRejectedValue(new Error("sin red"));
    await abrir();
    const sinRed = pintar();
    expect(soloPc).toContain("text-rose-400");
    expect(sinRed).toContain("text-rose-400");
    expect(sinRed).not.toBe(soloPc);
    responder(DATOS);
    await abrir();
    expect(pintar()).not.toContain("text-rose-400");
    e.fetch.mockResolvedValue({ ok: false, status: 500 });
    await abrir();
    const conAmbos = pintar();
    expect(conAmbos).toContain("text-rose-400");
    expect(numeros(conAmbos)).toEqual([1, 2, 3, 4]);
  });

  it("nombra los productos que no respondieron", async () => {
    responder({ ...DATOS, fallos: ["delfin", "rumbo"] });
    await abrir();
    expect(pintar()).toContain("Delfín, Rumbo");
  });

  it("relee cada minuto y al volver a la pestaña, sólo si se ve, y para al cerrar", async () => {
    const cerrar = await abrir();
    expect(e.fetch).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    expect(e.fetch).toHaveBeenCalledTimes(2);
    documento.hidden = true;
    vi.advanceTimersByTime(60_000);
    expect(e.fetch).toHaveBeenCalledTimes(2);
    documento.hidden = false;
    oyentes.get("visibilitychange")!();
    expect(e.fetch).toHaveBeenCalledTimes(3);
    const senal = (e.fetch.mock.lastCall![1] as { signal: AbortSignal }).signal;
    cerrar();
    expect(senal.aborted).toBe(true);
    expect(oyentes.size).toBe(0);
    vi.advanceTimersByTime(120_000);
    expect(e.fetch).toHaveBeenCalledTimes(3);
  });

  it("«Actualizar» pide lo último y se apaga mientras lee", async () => {
    await abrir();
    pintar();
    pulsar("Actualizar");
    expect(e.fetch.mock.lastCall![0]).toBe("/api/shady/github?ya=1");
    pintar();
    const boton = () => pintados.find((p) => p.tipo === "button")!.props.disabled;
    expect(boton()).toBe(true);
    await esperar();
    pintar();
    expect(boton()).toBe(false);
  });
});

it("sin repos en GitHub lo dice y no muestra un tablero vacío", async () => {
  responder({ consultado: AHORA, fallos: [], productos: [], elementos: [] });
  await abrir();
  const html = pintar();
  expect(html).toContain("Administrar repos");
  expect(html).not.toContain("<select");
});

describe("filtros y columnas", () => {
  beforeEach(async () => { await abrir(); });

  it("empieza con lo abierto de todos, con su enlace y su autor", () => {
    const html = pintar();
    expect(numeros(html)).toEqual([1, 2, 3, 4]);
    expect(columnasDe(html)).toEqual(FLUJO);
    expect(cuentas(html)).toEqual([4, 1, 0, 0, 0, 3]);
    expect(html).toContain('href="https://github.com/saihdez/geeper/issues/1"');
    expect(html).not.toContain("/pull/");
    expect(html.match(/ana · /g)).toHaveLength(3);
  });

  it("un PR abierto se abre aquí y uno cerrado, en GitHub", () => {
    const scrollTo = vi.fn();
    vi.stubGlobal("window", { scrollTo });
    pintar();
    const estado = pintados.filter((p) => p.tipo === "select")[1]!.props["aria-label"] as string;
    expect(cambiar("select", estado, "cerrados")).toContain('href="https://github.com/saihdez/geeper/pull/5"');
    cambiar("select", estado, "abiertos");
    pulsar("Arregla el Audio");
    expect(scrollTo).toHaveBeenCalledWith({ top: 0 });
    expect(pintar()).toBe("[pr 4]");
  });

  it("filtra por producto sin cambiar los números de los demás", () => {
    pintar();
    pulsar("Farol");
    const html = pintar();
    expect(numeros(html)).toEqual([2]);
    expect(cuentas(html)).toEqual([4, 1, 0, 0, 0, 3]);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Farol/);
  });

  it.each([
    ["abiertos", "issues", [1, 2], ["sky"]],
    ["abiertos", "prs", [3, 4], FLUJO.slice(1)],
    ["cerrados", "ambos", [5, 6, 7], ["violet", "emerald"]],
    ["cerrados", "issues", [6], ["emerald"]],
    ["cerrados", "prs", [5, 7], ["violet", "emerald"]],
    ["todos", "ambos", [1, 2, 3, 4, 5, 6, 7], [...FLUJO, "violet", "emerald"]],
    ["todos", "issues", [1, 2, 6], ["sky", "emerald"]],
  ])("%s + %s", (estado, tipo, esperados, colores) => {
    pintar();
    const [porTipo, porEstado] = pintados.filter((p) => p.tipo === "select").map((p) => p.props["aria-label"] as string);
    cambiar("select", porTipo!, tipo);
    const html = cambiar("select", porEstado!, estado);
    expect(numeros(html)).toEqual(esperados);
    expect(columnasDe(html)).toEqual(colores);
  });

  it("busca por título o número, sin mayúsculas ni espacios de más", () => {
    pintar();
    const buscar = pintados.find((p) => p.tipo === "input")!.props["aria-label"] as string;
    expect(numeros(cambiar("input", buscar, "  AUDIO "))).toEqual([4]);
    expect(numeros(cambiar("input", buscar, "#2"))).toEqual([2]);
  });

  it("muestra de a 30 por columna y vuelve a empezar al cambiar de producto", async () => {
    responder({ ...DATOS, elementos: Array.from({ length: 70 }, (_, i) => elemento(i + 1)) });
    await abrir();
    expect(numeros(pintar())).toHaveLength(30);
    pulsar("40");
    expect(numeros(pintar())).toHaveLength(60);
    pulsar("10");
    expect(numeros(pintar())).toHaveLength(70);
    pulsar("Geeper");
    expect(numeros(pintar())).toHaveLength(30);
  });
});
