import { afterEach, expect, it, vi } from "vitest";
import { olvidarTodo, recordado, recordar } from "@/lib/recuerdo";

afterEach(() => vi.unstubAllGlobals());

it("al fallar una pantalla se olvida lo recordado, también lo guardado en el navegador, y nada más", () => {
  const guardado: Record<string, string> = { "geeper-video-modelo": "x" };
  const metodos = { getItem: (k: string) => guardado[k] ?? null, setItem: (k: string, v: string) => { guardado[k] = v; }, removeItem: (k: string) => { delete guardado[k]; } };
  // Como en el navegador: Object.keys de localStorage da sólo las claves guardadas.
  const localStorage = new Proxy(guardado, { get: (o, k: string) => metodos[k as keyof typeof metodos] ?? o[k] });
  vi.stubGlobal("window", { localStorage });
  recordar("/api/x", { viejo: true });
  expect(recordado("/api/x")).toEqual({ viejo: true });
  olvidarTodo();
  expect(recordado("/api/x")).toBeNull();
  expect(Object.keys(guardado)).toEqual(["geeper-video-modelo"]);
});
