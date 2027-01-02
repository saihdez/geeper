import { describe, expect, it } from "vitest";
import { calcular, escenarios, Numeros } from "@/lib/anuncios/prelanzamiento/economia";
import { analizarPrecio, dondeQueda, leerRespuestas } from "@/lib/anuncios/prelanzamiento/precio";
import { calcularVeredicto } from "@/lib/anuncios/prelanzamiento/veredicto";
import { promptMiembro } from "@/servicios/anuncios/prelanzamiento/junta";

// El ejemplo de founder-skill (skills/founder-cfo/example.json); el README da los resultados esperados.
const CAFE = Numeros.parse({
  unidad: "taza", precio: 6.5,
  variables: [{ nombre: "Matcha", costo: 0.92 }, { nombre: "Leche", costo: 0.38 }, { nombre: "Vaso", costo: 0.24 }, { nombre: "Tarjeta", costo: 0.2 }],
  fijosMensuales: [{ nombre: "Sueldos", costo: 15500 }, { nombre: "Renta", costo: 11040 }],
  arranque: [8400, 6900, 4250, 1850, 2380, 1500].map((costo, i) => ({ nombre: `a${i}`, costo })),
  diasPorMes: 30, capacidadPorDia: 600, planPorDia: 383,
  rampa: [140, 170, 195, 215, 235, 250, 262, 272, 280, 287, 290, 292],
});

describe("economía (founder-cfo)", () => {
  const e = calcular(CAFE);
  it("da lo mismo que el README de founder-skill", () => {
    expect(e.contribucion).toBeCloseTo(4.76, 2);
    expect(Math.ceil(e.equilibrioPorDia!)).toBe(186);
    expect(Math.round(e.margenAlPlan! * 100)).toBe(38);
    expect(Math.round(e.gananciaAnio1)).toBe(93926);
    expect(e.mesRecuperacion).toBe(8);
    expect(Math.round(e.dineroNecesario)).toBe(34092);
    expect(e.alertas).toEqual([]);
  });
  it("avisa cuando cada venta pierde dinero", () => {
    const malo = calcular(CAFE, { precio: 1.5 });
    expect(malo.equilibrioPorDia).toBeNull();
    expect(malo.alertas[0]).toMatch(/pierde dinero/);
  });
  it("los «¿y si…?» empeoran el plan", () => {
    const [base, precio, ventas, costos] = escenarios(CAFE);
    for (const s of [precio!, ventas!, costos!]) expect(s.e.gananciaAnio1).toBeLessThan(base!.e.gananciaAnio1);
  });
  it("pide ventas al día", () => {
    expect(Numeros.safeParse({ precio: 5 }).success).toBe(false);
  });
});

describe("precio (founder-pricing)", () => {
  const texto = ["2,4,7,10", "3;5;8;12", "1.5 3 6 9", "2 4 6 9", "3 5 7 11", "2.5 4.5 7.5 11", "malo 1 2", "5 4 3 2"].join("\n");
  it("descarta líneas incompletas o desordenadas y cuenta", () => {
    const { filas, descartadas } = leerRespuestas(texto);
    expect(filas).toHaveLength(6);
    expect(descartadas).toBe(2);
  });
  it("hallo un rango razonable y ubica un precio", () => {
    const r = analizarPrecio(leerRespuestas(texto).filas);
    const { pmc, pme } = r.puntos;
    expect(pmc).not.toBeNull();
    expect(pme).not.toBeNull();
    expect(pmc!).toBeLessThan(pme!);
    expect(dondeQueda(r.puntos, (pmc! + pme!) / 2)).toBe("dentro");
    expect(dondeQueda(r.puntos, pme! + 5)).toBe("arriba");
  });
  it("da lo mismo que van_westendorp.py con las mismas respuestas", () => {
    // Salida del Python original: PMC 3.02, PME 8.01, OPP 3.03, IPP 5.01.
    const filas = leerRespuestas("2,4,7,10\n3;5;8;12\n1.5 3 6 9\n2 4 6 9\n3 5 7 11\n2.5 4.5 7.5 11").filas;
    const { pmc, pme, opp, ipp } = analizarPrecio(filas).puntos;
    expect([pmc, pme, opp, ipp].map((v) => Math.round(v! * 100) / 100)).toEqual([3.02, 8.01, 3.03, 5.01]);
  });
  it("pide al menos 5", () => {
    expect(() => analizarPrecio([[1, 2, 3, 4]])).toThrow(/al menos 5/);
  });
});

describe("veredicto (founder-plan)", () => {
  const compra = (n: number, de: number) => Array.from({ length: de }, (_, i) => ({ perfil: "x", decision: i < n ? ("compra" as const) : ("no-compra" as const), razon: "r", precios: null }));
  it("falta información sin números", () => expect(calcularVeredicto(null, [], 0.25).veredicto).toBe("falta"));
  it("listo cuando todo pasa", () => expect(calcularVeredicto(CAFE, compra(5, 15), 0.25).veredicto).toBe("listo"));
  it("todavía no si compra poca gente, y lo dice", () => {
    const r = calcularVeredicto(CAFE, compra(1, 15), 0.25);
    expect(r.veredicto).toBe("todavia-no");
    expect(r.chequeos.filter((c) => !c.ok)).toHaveLength(1);
  });
  it("todavía no si el primer año pierde", () => expect(calcularVeredicto({ ...CAFE, rampa: null, planPorDia: 50 }, [], 0.25).veredicto).toBe("todavia-no"));
});

describe("junta", () => {
  it("el prompt separa los datos de las instrucciones y no nombra a personas", () => {
    for (const l of ["ofertas", "monopolio", "producto"] as const) {
      const p = promptMiembro(l, { marca: "X" });
      expect(p.usuario).toContain("<datos>");
      expect(p.sistema + p.usuario).not.toMatch(/Hormozi|Thiel|Jobs|Isaacson/);
    }
  });
});
