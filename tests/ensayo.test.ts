/** El ensayo de «Una escena de acción»: siempre se ve, y la cámara que se elige es la que se filma. */
import { describe, expect, it } from "vitest";
import { conEnsayo, PedidoAccion, PlanAccion } from "@/lib/accion";
import { ALTURAS_TOMA, apoyo, camaraEn, FIGURAS, fraseCamara, MOVIMIENTOS_TOMA, PLANOS_TOMA, posicion, tomasAlReves, type CamaraToma } from "@/lib/ensayo";
import { dibujar, nuevoLienzo } from "@/lib/ensayo-dibujo";
import { promptCuadro, promptMovimiento, promptPlanAccion } from "@/servicios/accion";
import { esquemaParaOllama } from "@/servicios/llm-local";

const texto = { cuadro: "The cat mid-stride on the roof.", movimiento: "The cat runs along the ridge." };
const gato = {
  sujeto: "A ginger tabby cat.", lugar: "A tiled roof next to a pool.",
  maqueta: { figura: "animal", largo: 0.6, cosas: [
    { forma: "bloque", x: -4, z: 0, ancho: 8, alto: 3, fondo: 4 }, { forma: "agua", x: 4, z: 0, ancho: 7, alto: 0, fondo: 4 }, { forma: "arbol", x: 6, z: 3, ancho: 2, alto: 4, fondo: 2 },
  ] },
  tomas: [
    { ...texto, camara: { plano: "general", altura: "ojos", mueve: "sigue" }, recorrido: [{ x: -7, y: 3, z: 0 }, { x: -2, y: 3, z: 0 }] },
    { ...texto, camara: { plano: "general", altura: "ojos", mueve: "fija" }, recorrido: [{ x: -2, y: 3, z: 0 }, { x: 0, y: 3, z: 0 }, { x: 1.5, y: 3.4, z: 0 }, { x: 3, y: 0, z: 0 }] },
  ],
};
const claves = <T extends object>(o: T) => Object.keys(o) as (keyof T)[];

describe("ensayo", () => {
  it("con cualquier cámara y forma de video, el sujeto está a la vista en toda la toma", () => {
    const e = conEnsayo(PlanAccion.parse(gato));
    const tapados: string[] = [];
    for (const [W, H] of [[36, 64], [64, 36]] as const) for (const plano of claves(PLANOS_TOMA)) for (const altura of claves(ALTURAS_TOMA)) for (const mueve of claves(MOVIMIENTOS_TOMA)) {
      const camara: CamaraToma = { plano, altura, mueve };
      const lienzo = nuevoLienzo(W * 2, H * 2);
      const con = { ...e, tomas: e.tomas.map((t) => ({ ...t, camara })) };
      for (const i of [0, 1]) for (const u of [0, 0.5, 1]) if (dibujar(lienzo, con, i, u, u * 5) < 12) tapados.push(`${W}x${H} ${plano} ${altura} ${mueve} toma ${i} en ${u}`);
    }
    expect(tapados).toEqual([]);
  });

  it("dibuja todas las figuras", () => {
    const lienzo = nuevoLienzo(72, 128);
    for (const figura of FIGURAS) expect(dibujar(lienzo, conEnsayo(PlanAccion.parse({ ...gato, maqueta: { ...gato.maqueta, figura } })), 0, 0.5, 2.5), figura).toBeGreaterThan(20);
  });

  it("aparta lo que tapa al sujeto y no repite el encuadre al cortar", () => {
    const e = conEnsayo(PlanAccion.parse(gato));
    expect(e.maqueta.cosas[2]!.z).toBeLessThan(0);
    expect(e.maqueta.cosas[0]).toEqual(gato.maqueta.cosas[0]);
    expect(e.tomas[1]!.camara.plano).not.toBe(e.tomas[0]!.camara.plano);
    // Completarlo otra vez no lo cambia: lo que se vio es lo que se filma.
    expect(conEnsayo(e)).toEqual(e);
  });

  it("si la IA olvida el techo, lo pone; un dato mal no pierde los demás", () => {
    // Así respondió Nemotron.
    const e = conEnsayo(PlanAccion.parse({ ...gato, maqueta: { figura: "gato", largo: 0.5, cosas: [{ forma: "agua", x: 8, z: 8, ancho: 4, alto: 0.1, fondo: 0 }] }, tomas: [
      { ...texto, recorrido: [{ x: -3, y: 5, z: 0 }, { x: 0, y: 4.8, z: 0 }] }, { ...texto, recorrido: [{ x: 0, y: 4, z: 0 }, { x: 2, y: 0, z: 0 }] },
    ] }));
    expect(e.maqueta).toMatchObject({ figura: "objeto", largo: 0.5 });
    expect(e.maqueta.cosas.map((c) => c.forma)).toContain("agua");
    for (const u of [0, 0.5, 1]) expect(apoyo(e.maqueta, posicion(e.tomas[0]!.recorrido, u))).toBeGreaterThan(4);
    expect(conEnsayo(PlanAccion.parse(e))).toEqual(e);
    const vuela = conEnsayo(PlanAccion.parse({ ...gato, maqueta: { figura: "avion", largo: 10, cosas: [] }, tomas: [{ ...texto, recorrido: [{ x: 0, y: 40, z: 0 }, { x: 80, y: 40, z: 0 }] }] }));
    expect(vuela.maqueta.cosas).toEqual([]);
  });

  it("si la IA escribe mal la maqueta, el plan sigue y hay ensayo", () => {
    const e = conEnsayo(PlanAccion.parse({ ...gato, maqueta: { figura: "gato" }, tomas: [{ ...texto, camara: "de lado", recorrido: [] }, texto] }));
    expect(e.maqueta.figura).toBe("objeto");
    expect(dibujar(nuevoLienzo(72, 128), e, 1, 0.5, 2)).toBeGreaterThan(40);
  });

  it("la cámara fija no cambia de lugar", () => {
    const e = conEnsayo(PlanAccion.parse(gato));
    e.tomas[1]!.camara = { plano: "cerca", altura: "ojos", mueve: "fija" };
    expect(camaraEn(e, 1, 0).ojo).toEqual(camaraEn(e, 1, 1).ojo);
  });

  it("reconoce la toma que va hacia el otro lado", () => {
    const alReves = { ...gato, tomas: [gato.tomas[0], { ...gato.tomas[1], recorrido: [{ x: 3, y: 0, z: 0 }, { x: -3, y: 0, z: 0 }] }] };
    expect(tomasAlReves(conEnsayo(PlanAccion.parse(alReves)))).toEqual([1]);
    expect(tomasAlReves(conEnsayo(PlanAccion.parse(gato)))).toEqual([]);
  });

  it("se filma con la cámara del ensayo; un plan de antes, sin cámara, sigue sirviendo", () => {
    const e = conEnsayo(PlanAccion.parse(gato));
    e.tomas[0]!.camara = { plano: "cerca", altura: "suelo", mueve: "rodea" };
    expect(promptMovimiento(e, 0)).toContain(fraseCamara(e.tomas[0]!.camara));
    expect(promptCuadro(e, 0)).toContain(PLANOS_TOMA.cerca);
    expect(promptMovimiento(PlanAccion.parse({ ...gato, maqueta: undefined, tomas: [texto] }), 0)).not.toContain("Camera:");
  });

  it("el ensayo tiene que ser de la duración pedida", () => {
    const base = { que: "Un gato salta a la piscina", formato: "9:16" };
    expect(PedidoAccion.safeParse({ ...base, tomas: 2, plan: gato }).success).toBe(true);
    expect(PedidoAccion.safeParse({ ...base, tomas: 3, plan: gato }).success).toBe(false);
  });

  it("la IA local recibe el esquema y las opciones de verdad", () => {
    expect(JSON.stringify(esquemaParaOllama(PlanAccion))).toContain("recorrido");
    for (const o of [PLANOS_TOMA, ALTURAS_TOMA, MOVIMIENTOS_TOMA]) for (const k of claves(o)) expect(promptPlanAccion("un gato", 2)).toContain(`"${k}"`);
  });
});
