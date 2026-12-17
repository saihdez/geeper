import { describe, expect, it } from "vitest";
import { corregirTiempos, listaDeCuadros } from "../src/lib/demo-web-toma";

describe("demo-web-toma: piezas puras de la toma", () => {
  it("listaDeCuadros: cada cuadro dura hasta el siguiente y el último hasta tFin", () => {
    const s = listaDeCuadros(
      [
        { archivo: "/a/c0.jpg", t: 10 },
        { archivo: "/a/c1.jpg", t: 10.5 },
        { archivo: "/a/c2.jpg", t: 10.5 },
      ],
      12,
    );
    expect(s).toBe(
      "file '/a/c0.jpg'\nduration 0.5000\nfile '/a/c1.jpg'\nduration 0.0010\nfile '/a/c2.jpg'\nduration 1.5000\nfile '/a/c2.jpg'\n",
    );
  });

  it("corregirTiempos: suma la corrección y nunca baja de 0", () => {
    expect(corregirTiempos([{ t: 1, n: "a" }, { t: 0.2, n: "b" }], -0.5)).toEqual([
      { t: 0.5, n: "a" },
      { t: 0, n: "b" },
    ]);
  });
});
