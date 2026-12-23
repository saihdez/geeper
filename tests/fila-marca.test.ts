import { expect, it } from "vitest";
import { fondoPara } from "@/components/fila-marca";

const pixeles = (...p: number[][]) => p.flat();

it("elige el fondo donde el logo se lee, sin contar lo transparente", () => {
  const [marino, amarillo, blanco, vacio] = [[10, 20, 60, 255], [245, 179, 1, 255], [255, 255, 255, 255], [0, 0, 0, 0]];
  expect(fondoPara(pixeles(marino!, marino!, amarillo!, vacio!))).toBe("claro");
  expect(fondoPara(pixeles(blanco!, blanco!, amarillo!))).toBe("oscuro");
  expect(fondoPara(pixeles(amarillo!, vacio!, vacio!))).toBeNull();
  expect(fondoPara(pixeles(vacio!))).toBeNull();
});
