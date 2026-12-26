/** Fija lo que pinta «Novedades» en cada estado y lo que hace cada botón. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Novedades } from "@/components/novedades";
import type { Informe, Novedad } from "@/lib/novedades";
import { pintados, pulsar } from "./ayudas/elementos";
import { empezarPintada, esperar, olvidarEstado } from "./ayudas/estado";

const e = vi.hoisted(() => ({
  datos: null as unknown, error: null as string | null, ver: true,
  setVer: vi.fn(), pedir: vi.fn(), recargar: vi.fn(async () => {}), copiar: vi.fn(),
}));
vi.mock("react/jsx-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
vi.mock("react/jsx-dev-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
vi.mock("react", async (original) => ({ ...(await original<object>()), useState: (await import("./ayudas/estado")).useStateGuardado }));
vi.mock("@/components/use-recordar", () => ({ useRecordar: (_: string, inicial: unknown) => (inicial === undefined ? [undefined, vi.fn()] : [e.ver, e.setVer]) }));
vi.mock("@/components/comun", async (original) => ({
  ...(await original<typeof import("@/components/comun")>()),
  pedir: e.pedir,
  useSondeo: () => ({ datos: e.datos, error: e.error, recargar: e.recargar }),
}));

const novedad = (id: string, mas: Partial<Novedad> = {}): Novedad =>
  ({ id, repo: `autor/${id}`, como: ["codigo"], que: `la parte ${id}`, base: { revisado: "2026-01-02" }, nuevas: [], commits: [], masCommits: false, ...mas });
const version = (n: number, notas = "") => ({ version: `v${n}`, fecha: "2026-02-03", url: `https://ejemplo.test/v${n}`, notas });
const commit = (n: number) => ({ sha: `abc${n}`, fecha: "2026-02-04", mensaje: `cambio ${n}`, url: `https://ejemplo.test/c${n}` });
const informe = (novedades: Novedad[], mas: Partial<Informe> = {}): Informe => ({ fecha: "2026-03-04T12:00:00.000Z", novedades, ...mas });
const varios = <T,>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i + 1));

const TODO = informe([
  novedad("web", { como: ["web"], nuevas: [version(2, "notas")], base: { version: "v1", revisado: "2026-01-02" } }),
  novedad("codigo", { como: ["web", "codigo", "otra" as "web"], nuevas: varios(7, (i) => version(i, i === 1 ? "x".repeat(1600) : "")), commits: varios(17, commit), masCommits: true }),
  novedad("commits", { como: ["binario", "servicio"], commits: [commit(1)] }),
  novedad("al-dia"),
  novedad("en-espera", { error: "sin cupo", enEspera: true }),
  novedad("rota", { error: "no responde" }),
  novedad("rota-2", { error: "otra cosa" }),
], { limiteHasta: "2026-03-04T13:00:00.000Z" });

const pintar = () => {
  empezarPintada();
  pintados.length = 0;
  return renderToStaticMarkup(createElement(Novedades));
};

beforeEach(() => {
  // Las horas que se pintan dependen de la zona del equipo.
  vi.stubEnv("TZ", "America/Costa_Rica");
  vi.clearAllMocks();
  olvidarEstado();
  Object.assign(e, { datos: TODO, error: null, ver: true });
  e.pedir.mockResolvedValue({});
  vi.stubGlobal("navigator", { clipboard: { writeText: e.copiar } });
  e.copiar.mockResolvedValue(undefined);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Novedades: lo que pinta", () => {
  it.each<[string, Partial<typeof e>]>([
    ["oculta", { ver: false }],
    ["oculta y sin datos", { ver: false, datos: null }],
    ["cargando", { datos: null }],
    ["no se pudo leer", { datos: null, error: "sin red" }],
    ["al día", { datos: informe([novedad("al-dia")]) }],
    ["en espera sin hora", { datos: informe([novedad("en-espera", { error: "sin cupo", enEspera: true })]) }],
    ["con de todo", {}],
  ])("%s", (_, cambios) => {
    Object.assign(e, cambios);
    expect(pintar()).toMatchSnapshot();
  });
});

describe("Novedades: lo que hacen los botones", () => {
  it("mostrar y ocultar se recuerdan", () => {
    pintar();
    pulsar("Ocultar");
    expect(e.setVer).toHaveBeenLastCalledWith(false);
    e.ver = false;
    pintar();
    pulsar("Mostrar");
    expect(e.setVer).toHaveBeenLastCalledWith(true);
  });

  it("buscar ahora: apaga el botón, pregunta, recarga y lo vuelve a prender", async () => {
    const reposo = pintar();
    pulsar("Buscar");
    const buscando = pintar();
    expect(buscando).not.toBe(reposo);
    expect(buscando).toMatch(/<button[^>]*disabled/);
    await esperar();
    expect(e.pedir).toHaveBeenCalledExactlyOnceWith("/api/novedades?ahora=1");
    expect(e.recargar).toHaveBeenCalledOnce();
    expect(pintar()).toBe(reposo);
  });

  it("buscar ahora: si falla, lo dice y no recarga", async () => {
    e.pedir.mockRejectedValue(new Error("GitHub no contesta"));
    pintar();
    pulsar("Buscar");
    await esperar();
    const html = pintar();
    expect(html).toContain("GitHub no contesta");
    expect(html).not.toMatch(/<button[^>]*disabled/);
    expect(e.recargar).not.toHaveBeenCalled();
  });

  it("copiar: marca sólo la frase copiada; si no se puede, ninguna", async () => {
    pintar();
    pulsar("Copiar");
    await esperar();
    expect(e.copiar).toHaveBeenCalledExactlyOnceWith("/novedades commits");
    expect(pintar().match(/>Copiado/g)).toHaveLength(1);
    e.copiar.mockRejectedValue(new Error("sin permiso"));
    pulsar("Copiar");
    await esperar();
    expect(pintar()).not.toContain(">Copiado");
  });
});
