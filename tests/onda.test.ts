import { describe, expect, it } from "vitest";
import { compilar } from "@/lib/compilador";
import { aplicarEdicion } from "@/lib/ediciones";
import { filtroEfectos } from "@/lib/efectos";
import { Efecto } from "@/lib/efectos-esquema";
import { envolventeDe, ONDA_POR_SEGUNDO, trazoOnda } from "@/lib/onda";
import { PLANTILLAS_INICIALES } from "@/lib/plantillas";
import { proyectoDePrueba } from "./fixtures";

function pcm(tramos: [segundos: number, amplitud: number][]): Buffer {
  const datos = tramos.flatMap(([s, a]) => Array.from({ length: s * 8000 }, (_, i) => Math.round((i % 2 ? a : -a) * 32767)));
  const b = Buffer.alloc(datos.length * 2);
  datos.forEach((v, i) => b.writeInt16LE(v, i * 2));
  return b;
}

describe("onda de la voz", () => {
  it("el volumen va de 0 a 1, con lo más fuerte en 1", () => {
    const v = envolventeDe(pcm([[1, 0.25], [1, 0], [1, 0.5]]));
    expect(v).toHaveLength(3 * ONDA_POR_SEGUNDO);
    expect(v[0]).toBeCloseTo(0.5, 2);
    expect(v[ONDA_POR_SEGUNDO + 1]).toBe(0);
    expect(v.at(-1)).toBe(1);
  });
  it("un casi silencio no se amplifica", () => {
    expect(Math.max(...envolventeDe(pcm([[1, 0.001]])))).toBeLessThan(0.1);
    expect(envolventeDe(Buffer.alloc(0))).toEqual([]);
  });
  it("dibuja una barra por muestra, centrada", () => {
    expect(trazoOnda([1, 0], 10, 100)).toBe("M0 0v100M10 48v4");
  });
});

describe("posterizar", () => {
  it("deja cada canal en los tonos pedidos", () => {
    const f = filtroEfectos("x", [Efecto.parse({ tipo: "posterizar", niveles: 3 })], 100, 100);
    expect(f.defs).toContain('type="discrete" tableValues="0 0.5 1"');
  });
});

describe("la onda en el video", () => {
  const plantilla = PLANTILLAS_INICIALES[0]!.datos;
  const volumen = [0.2, 1, 0.5, 0];
  const html = (p = proyectoDePrueba(), v: number[] = volumen) => compilar(p, plantilla, "/m.wav", "/p", {}, {}, [], v).html;
  it("sin pedirla, el video compila igual que antes", () => {
    expect(html()).toBe(html(proyectoDePrueba(), []));
    expect(html()).not.toContain('id="onda"');
  });
  it("fijarOnda la pone y la quita", () => {
    const con = aplicarEdicion(proyectoDePrueba(), { tipo: "fijarOnda", posicion: "abajo" });
    expect(html(con)).toContain('id="onda"');
    expect(html(con)).toContain("onda-dicho");
    expect(aplicarEdicion(con, { tipo: "fijarOnda", posicion: null }).onda).toBeUndefined();
  });
});
