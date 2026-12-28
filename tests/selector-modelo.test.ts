import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { SelectorModelo } from "@/components/selector-modelo";
import { empezarPintada, esperar, olvidarEstado } from "./ayudas/estado";
import { pulsar } from "./ayudas/elementos";

vi.mock("react/jsx-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
vi.mock("react/jsx-dev-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
const efectos = vi.hoisted(() => ({ turno: 0, previos: [] as unknown[][] }));
vi.mock("react", async (original) => ({
  ...(await original<object>()), useState: (await import("./ayudas/estado")).useStateGuardado,
  useEffect: (fn: () => void, deps: unknown[]) => {
    const i = efectos.turno++;
    const anterior = efectos.previos[i];
    if (!anterior || deps.some((v, j) => anterior[j] !== v)) fn();
    efectos.previos[i] = deps;
  },
}));

it("permite recuperar la lista de modelos tras un fallo de lectura", async () => {
  olvidarEstado();
  const leer = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true, json: () => ({
    opciones: [{ id: "auto", nombre: "Automático" }], elegido: "auto", fija: false,
  }) });
  vi.stubGlobal("fetch", leer);
  const pintar = () => {
    efectos.turno = 0;
    empezarPintada();
    return renderToStaticMarkup(createElement(SelectorModelo, { tarea: "guion" }));
  };
  try {
    pintar();
    await esperar();
    expect(pintar()).toContain('role="alert"');
    expect(leer).toHaveBeenCalledTimes(1);
    pulsar("Volver a intentar");
    pintar();
    await esperar();
    expect(pintar()).toContain("Automático");
    expect(leer).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("explica la sustitución sin guardar nada hasta que se elija un modelo", async () => {
  olvidarEstado();
  efectos.previos = [];
  const leer = vi.fn().mockResolvedValue({ ok: true, json: () => ({
    opciones: [{ id: "auto", nombre: "Automático" }], elegido: "auto", fija: false, sustituido: true,
  }) });
  vi.stubGlobal("fetch", leer);
  const pintar = () => {
    efectos.turno = 0;
    empezarPintada();
    return renderToStaticMarkup(createElement(SelectorModelo, { tarea: "guion" }));
  };
  try {
    pintar();
    await esperar();
    expect(pintar()).toContain("El modelo guardado");
    expect(leer).toHaveBeenCalledTimes(1);
  } finally { vi.unstubAllGlobals(); }
});
