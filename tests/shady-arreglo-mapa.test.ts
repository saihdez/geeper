import { expect, it } from "vitest";
import { iniciarArreglo, siguienteLote } from "../scripts/shady/arreglo-mapa";
import type { Hallazgo } from "@/servicios/shady/mapas";

const avisos = (n: number): Hallazgo[] => Array.from({ length: n }, (_, i) => ({
  id: String(i), nivel: "warning", tipo: "funcion-compleja", archivo: "carpeta/".repeat(20) + i + ".ts", funcion: "fn" + i, texto: "compleja",
}));

it("reparte los 634 avisos entre tres lotes de Ultra, sin repetir y sin insistir si ninguno mejora", () => {
  const estado = iniciarArreglo();
  const lista = avisos(634);
  const siguiente = () => siguienteLote(estado, lista, "nemotron-ultra");
  for (const n of [250, 250, 134]) expect(siguiente().pedido?.match(/funcion-compleja/g)).toHaveLength(n);
  expect(siguiente().pedido).toBeUndefined();
});

it("vuelve sobre los problemas que quedan después de una mejora pequeña", () => {
  const estado = iniciarArreglo();
  expect(siguienteLote(estado, avisos(40)).pedido).toBeTruthy();
  expect(siguienteLote(estado, avisos(32)).pedido).toContain("32 pendientes");
  expect(siguienteLote(estado, avisos(10)).pedido).toContain("10 pendientes");
  expect(siguienteLote(estado, []).pedido).toBeUndefined();
});

it("detiene el trabajo si suben los errores aunque baje el total", () => {
  const estado = iniciarArreglo();
  siguienteLote(estado, avisos(600));
  expect(siguienteLote(estado, [{ ...avisos(1)[0]!, nivel: "error" }]).aviso).toContain("Aumentaron");
});

it("termina la pasada aunque se repita el identificador de Archify", () => {
  const estado = iniciarArreglo();
  const lista = avisos(251).map(h => ({ ...h, id: "común" }));
  const siguiente = () => siguienteLote(estado, lista, "nemotron-ultra");
  expect(siguiente().pedido).toContain("fn249");
  expect(siguiente().pedido).toContain("fn250");
  expect(siguiente().pedido).toBeUndefined();
});
