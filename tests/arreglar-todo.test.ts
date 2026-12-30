import { describe, expect, it } from "vitest";
import { aceptarFrases, frasesPorAcortar, moverCongeladas, palabrasSeguras } from "@/lib/arreglar-todo";
import { arregloDe, hayArreglo } from "@/lib/qc-explicado";
import { aplicarEdicion } from "@/lib/ediciones";
import { escenasEnLinea } from "@/lib/linea";
import { proyectoDePrueba } from "./fixtures";

const conConfianza = (cs: number[]) => {
  const p = proyectoDePrueba();
  let i = 0;
  for (const e of escenasEnLinea(p)) for (const w of e.escena.palabras) w.confianza = cs[i++] ?? 1;
  return p;
};

describe("arreglar todo", () => {
  it("sabe qué reglas corrige y cuáles decide la persona", () => {
    expect(["duplicados", "alineacion", "subtitulos", "ritmo", "silencio", "sonoridad"].map(arregloDe)).toEqual(["imagen", "palabras", "subtitulos", "musica", "musica-nueva", "tecnico"]);
    expect(["licencias", "clip", "ampliacion", "zonas-seguras"].map(arregloDe)).toEqual([null, null, null, null]);
    expect(hayArreglo([{ id: "licencias", ok: false }, { id: "ritmo", ok: true }])).toBe(false);
    expect(hayArreglo([{ id: "ritmo", ok: false, aviso: true }])).toBe(true);
  });

  it("mueve sólo la escena congelada que no se movía", () => {
    const p = proyectoDePrueba();
    const e2 = escenasEnLinea(p)[1]!;
    const eds = moverCongeladas(p, { congelados: [{ inicio: e2.inicio + 0.5, dur: 1.2 }] });
    expect(eds.map((e) => "escena" in e && e.escena)).toEqual(["e02"]);
    expect(moverCongeladas(eds.reduce(aplicarEdicion, p), { congelados: [{ inicio: e2.inicio + 0.5, dur: 1.2 }] })).toEqual([]);
    expect(moverCongeladas(p, { proporcion: 0.14, congelados: [] })).toEqual([]);
  });

  it("confirma una palabra dudosa entre dos seguras, y nunca dos seguidas ni en una grabación", () => {
    // La última de e01 (índice 4), entre dos buenas; las 7 y 8 van seguidas.
    const p = conConfianza([1, 1, 1, 1, 0.2, 1, 1, 0.2, 0.2]);
    expect(palabrasSeguras(p)).toEqual([{ tipo: "confirmarPalabras", escena: "e01", desde: 4, hasta: 5 }]);
    p.assets.voz!.source = "archivo";
    expect(palabrasSeguras(p)).toEqual([]);
  });

  it("acorta sólo los subtítulos rápidos y no acepta uno largo, vacío o con otras cifras", () => {
    const p = proyectoDePrueba();
    expect(frasesPorAcortar(p)).toEqual([]);
    p.escenas.e01!.correcciones = [{ desde: 0, hasta: 5, texto: "Una explicación larguísima con 25 detalles innecesarios sobre prácticamente cualquier cosa imaginable del mundo" }];
    const frases = frasesPorAcortar(p);
    expect(frases).toHaveLength(1);
    expect(frases[0]).toMatchObject({ escena: "e01", desde: 0, hasta: 5 });
    expect(frases[0]!.max).toBeLessThan(frases[0]!.texto.length);
    for (const mala of ["", "x".repeat(200), "Con 30 detalles"]) expect(aceptarFrases(frases, [mala])).toEqual([]);
    const bien = aceptarFrases(frases, ["Hay 25 detalles"]);
    expect(frasesPorAcortar(bien.reduce(aplicarEdicion, p))).toEqual([]);
  });
});
