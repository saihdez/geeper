/** scripts/calidad-ui.ts con un navegador de mentira: qué cuenta como problema y con qué código sale. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DESTINOS } from "@/lib/destinos";

const e = vi.hoisted(() => ({ estado: 200 as number | null, alertas: 0, titulos: 1, sinNombre: 0, desborde: 0, falla: false, cerrado: 0, anchos: [] as number[] }));
vi.mock("playwright-core", () => {
  const de = (n: () => number) => ({ count: async () => n(), first: () => ({ waitFor: async () => undefined }) });
  const main = {
    waitFor: async () => { if (e.falla) throw new TypeError("no cargó"); },
    getByRole: (rol: string) => de(() => (rol === "alert" ? e.alertas : rol === "heading" ? e.titulos : rol === "button" ? e.sinNombre : 0)),
  };
  const pagina = {
    on: () => undefined, waitForTimeout: async () => undefined, locator: () => main, evaluate: async () => e.desborde,
    setViewportSize: async ({ width }: { width: number }) => void e.anchos.push(width),
    goto: async () => (e.estado === null ? null : { ok: () => e.estado === 200, status: () => e.estado }),
  };
  return { chromium: { launch: async () => ({ newPage: async () => pagina, close: async () => void e.cerrado++ }) } };
});

const argv = process.argv;
beforeEach(() => { Object.assign(e, { estado: 200, alertas: 0, titulos: 1, sinNombre: 0, desborde: 0, falla: false, cerrado: 0, anchos: [] }); vi.resetModules(); });
afterEach(() => { process.argv = argv; process.exitCode = undefined; vi.restoreAllMocks(); });

const ruta = DESTINOS[0]!.ruta;
async function correr() {
  process.argv = ["node", "calidad-ui", ruta];
  const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
  await import("../scripts/calidad-ui");
  await vi.waitFor(() => expect(log).toHaveBeenCalledTimes(2));
  return { dicho: log.mock.calls[0]![1], resumen: log.mock.calls[1]![0], codigo: process.exitCode };
}

it.each<[string, Partial<typeof e>, string]>([
  ["bien", {}, "OK"],
  ["sin respuesta", { estado: null }, "Navegación sin respuesta HTTP"],
  ["con todo mal", { estado: 500, alertas: 1, titulos: 2, sinNombre: 3, desborde: 9 }, "HTTP 500, alerta visible, 1440px desborde 9px, h1 visibles 2, button sin nombre 3, 390px desborde 9px"],
  ["no carga", { falla: true }, "TypeError"],
])("%s", async (_, cambios, dicho) => {
  Object.assign(e, cambios);
  const mal = dicho !== "OK";
  expect(await correr()).toEqual({ dicho, resumen: { rutas: 1, problemas: mal ? 1 : 0 }, codigo: mal ? 1 : undefined });
  expect(e.cerrado).toBe(1);
  expect(e.anchos).toEqual(e.falla ? [1440] : [1440, 1440, 390]);
});
