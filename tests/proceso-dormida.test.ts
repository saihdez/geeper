import { afterEach, expect, it, vi } from "vitest";
import { trasDespierta } from "@/lib/proceso";

afterEach(() => vi.useRealTimers());

it("el límite vence a su hora y se puede cancelar", () => {
  vi.useFakeTimers();
  const hacer = vi.fn();
  trasDespierta(40_000, hacer);
  vi.advanceTimersByTime(39_999);
  expect(hacer).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(hacer).toHaveBeenCalledOnce();
  const otro = vi.fn();
  trasDespierta(40_000, otro)();
  vi.advanceTimersByTime(100_000);
  expect(otro).not.toHaveBeenCalled();
});

it("con la computadora dormida no corre: al despertar sólo vence el tramo que estaba en marcha", () => {
  const pendientes: (() => void)[] = [];
  const reloj = vi.spyOn(globalThis, "setTimeout").mockImplementation(((f: () => void) => { pendientes.push(f); return 0; }) as never);
  const hacer = vi.fn();
  trasDespierta(20 * 60_000, hacer);
  // Despertar: el sistema vence de golpe lo que estaba puesto, por mucho que haya dormido.
  pendientes.shift()!();
  expect(hacer).not.toHaveBeenCalled();
  expect(pendientes).toHaveLength(1);
  reloj.mockRestore();
});
