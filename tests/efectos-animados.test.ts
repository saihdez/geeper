import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { compilar } from "@/lib/compilador";
import { aplicarEdicion } from "@/lib/ediciones";
import { cajaAnimado, cuadroEn, duracionNatural, efectoAnimado, EFECTOS_ANIMADOS, GRUPOS_ANIMADOS } from "@/lib/efectos-animados";
import { PLANTILLAS_INICIALES } from "@/lib/plantillas";
import { proyectoDePrueba } from "./fixtures";

const plantilla = PLANTILLAS_INICIALES[0]!.datos;
const archivo = (id: string) => path.join(__dirname, "..", "efectos-animados", `${id}.webp`);

describe("efectos animados", () => {
  it("el catálogo coincide con sus archivos y pesa menos de 10 MB", () => {
    expect(EFECTOS_ANIMADOS).toHaveLength(24);
    let total = 0;
    for (const e of EFECTOS_ANIMADOS) {
      total += statSync(archivo(e.id)).size;
      expect(createHash("sha256").update(readFileSync(archivo(e.id))).digest("hex"), e.id).toBe(e.sha256);
      expect(Object.keys(GRUPOS_ANIMADOS)).toContain(e.grupo);
    }
    expect(total).toBeLessThan(10_000_000);
  });

  it("cuadro por tiempo: el bucle vuelve a empezar y lo demás se queda en el último", () => {
    expect(cuadroEn({ fps: 15, cuadros: 30, bucle: true }, 0)).toBe(0);
    expect(cuadroEn({ fps: 15, cuadros: 30, bucle: true }, 1)).toBe(15);
    expect(cuadroEn({ fps: 15, cuadros: 30, bucle: true }, 2.2)).toBe(3);
    expect(cuadroEn({ fps: 15, cuadros: 30, bucle: false }, 9)).toBe(29);
  });

  it("«cubrir» llena el cuadro vertical con un efecto apaisado", () => {
    const c = cajaAnimado({ ancho: 320, alto: 180 }, "cubrir", 0, 0, 1080, 1920);
    expect(c.h).toBe(1920);
    expect(c.x).toBeLessThan(0);
    expect(c.x + c.w / 2).toBeCloseTo(540, 6);
  });

  it("sin efectos el HTML no cambia; con uno, salta de cuadro en su momento y se puede quitar", () => {
    const base = proyectoDePrueba();
    const sin = compilar(base, plantilla, "/m.wav", "/p");
    expect(sin.html).not.toContain("animado");
    const fogata = efectoAnimado("campfire")!;
    const p = aplicarEdicion(base, { tipo: "agregarAnimado", animado: { efecto: "campfire", inicio: 1, duracion: duracionNatural(fogata), x: 0.5, y: 0.5, tamano: "medio" } });
    const con = compilar(p, plantilla, "/m.wav", "/p");
    expect(con.archivos["assets/anim-campfire.webp"]).toBe(archivo("campfire"));
    expect(con.html).toContain('data-start="1.000" data-duration="4.000"');
    // El cuadro del segundo 1 + 2/15 es el tercero de la primera fila: dos anchos a la izquierda.
    expect(con.html).toContain('{"id":"fxa-anim-1-hoja","t":1.1333,"x":-1296,"y":0}');
    expect(aplicarEdicion(p, { tipo: "quitarAnimado", id: "anim-1" }).animados).toBeUndefined();
    expect(() => aplicarEdicion(base, { tipo: "agregarAnimado", animado: { efecto: "nada", inicio: 0, duracion: 1, x: 0.5, y: 0.5, tamano: "medio" } })).toThrow();
  });
});
