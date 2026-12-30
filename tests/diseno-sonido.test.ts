import { describe, expect, it } from "vitest";
import { aplicarEdicion } from "../src/lib/ediciones";
import { validarProyecto, type Proyecto } from "../src/lib/esquema";
import { anclaDePalabra, cambiosQueSuenan, momentoDe, PISTA_AUTO, seguirSonidos, volumenJunto, type Ancla } from "../src/lib/diseno-sonido";
import { proyectoDePrueba } from "./fixtures";

/** Un video de `n` escenas de 3 s, todas con la frase terminada. */
function largo(n: number): Proyecto {
  const p = proyectoDePrueba();
  const [voz, visual] = [p.pistas.find((x) => x.id === "voz")!, p.pistas.find((x) => x.id === "visual")!];
  for (let i = 3; i < n; i++) {
    const id = `x${i}`;
    p.escenas[id] = { ...structuredClone(p.escenas.e01!), id, palabras: p.escenas.e01!.palabras.map((w) => ({ ...w, inicio: w.inicio + i * 3, fin: w.fin + i * 3 })) };
    voz.clips.push({ ...voz.clips[0]!, id: `voz-${id}`, escena: id, rango: { inicio: i * 3, duracion: 3 } });
    visual.clips.push({ ...visual.clips[0]!, id: `vis-${id}`, escena: id });
  }
  p.assets.voz!.duracion = n * 3;
  return validarProyecto(p);
}

/** Con un sonido automático atado a cada ancla, 0,2 s antes. */
function conSonidos(p: Proyecto, anclas: Ancla[]): Proyecto {
  const q = structuredClone(p);
  q.assets.s = { ...q.assets.voz!, id: "s", duracion: 1 };
  q.pistas.push({ id: PISTA_AUTO, tipo: "audio", clips: anclas.map((a, i) => ({ id: `a${i}`, asset: "s", rango: { inicio: 0, duracion: 0.5 }, inicio: Math.max(0, momentoDe(p, a)! - 0.2) })) });
  q.origen.sonidos = { anclas: Object.fromEntries(anclas.map((ancla, i) => [`a${i}`, { ancla, desfase: -0.2 }])) };
  return validarProyecto(q);
}
const inicios = (p: Proyecto) => p.pistas.find((x) => x.id === PISTA_AUTO)?.clips.map((c) => [c.id, c.inicio]) ?? [];

describe("qué cambios de escena suenan", () => {
  it("unos dos cada 30 segundos, separados y nunca en todos los cortes", () => {
    const c = cambiosQueSuenan(largo(20)); // 60 s, 19 cortes
    expect(c.length).toBeGreaterThanOrEqual(3);
    expect(c.length).toBeLessThanOrEqual(4);
    for (let i = 1; i < c.length; i++) expect(c[i]!.inicio - c[i - 1]!.inicio).toBeGreaterThanOrEqual(8);
  });

  it("un corte a mitad de frase queda callado; gana el que tiene su propia transición", () => {
    const p = proyectoDePrueba();
    p.escenas.e01!.palabras.at(-1)!.texto = "seis,";
    expect(cambiosQueSuenan(p).map((x) => x.escena)).toEqual(["e03"]);
    p.pistas.find((x) => x.id === "visual")!.clips[1]!.transicion = { tipo: "zoom", duracion: 0.4 };
    expect(cambiosQueSuenan(p).map((x) => x.escena)).toEqual(["e02"]);
  });

  it("si justo ahí aparece un texto, suena el texto y no el cambio", () => {
    const p = proyectoDePrueba();
    p.textos = [3.2, 6.5].map((inicio, i) => ({ id: `t${i}`, texto: "Hola", inicio, duracion: 1, estilo: "rotulo", posicion: "arriba" }));
    expect(cambiosQueSuenan(p)).toEqual([]);
  });
});

describe("volumen junto a la voz", () => {
  it("un sonido más fuerte baja y uno más flojo sube, hasta quedar igual de lejos de la voz", () => {
    const final = (lufs: number) => lufs + 20 * Math.log10(volumenJunto("texto", lufs, -18));
    expect(final(-10)).toBeCloseTo(-25, 1);
    expect(final(-24)).toBeCloseTo(-25, 1);
    expect(volumenJunto("fondo", -16, -18)).toBeLessThan(volumenJunto("cambio", -16, -18));
  });
});

describe("los sonidos automáticos siguen a lo suyo al editar", () => {
  const base = () => {
    const p = proyectoDePrueba();
    p.textos.push({ id: "t1", texto: "Hola", inicio: 5, duracion: 1, estilo: "rotulo", posicion: "arriba" });
    return conSonidos(p, [{ a: "escena", escena: "e03" }, { a: "texto", texto: "t1" }, anclaDePalabra(p, 3.3 + 1)!, { a: "cierre" }]);
  };

  it("sin cambios no mueve nada", () => {
    expect(inicios(seguirSonidos(base()))).toEqual([["a0", 6.1], ["a1", 4.8], ["a2", 4.1], ["a3", 9.1]]);
  });

  it("al acortar la primera escena se corren los de después", () => {
    const p = base();
    p.escenas.e01!.recortes = [{ inicio: 0, fin: 1, motivo: "palabras" }];
    expect(inicios(seguirSonidos(p))).toEqual([["a0", 5.1], ["a1", 4.8], ["a2", 3.1], ["a3", 8.1]]);
  });

  it("si se quita la palabra o el texto, su sonido se va; el que la persona quitó no vuelve", () => {
    let p = base();
    p.escenas.e02!.recortes = [{ inicio: 3.9, fin: 4.45, motivo: "palabras" }];
    p.textos = [];
    p = aplicarEdicion(p, { tipo: "quitarClipLibre", clip: "a3" });
    expect(inicios(seguirSonidos(p)).map((x) => x[0])).toEqual(["a0"]);
  });

  it("un proyecto de antes, sin anclas guardadas, queda como estaba", () => {
    const p = base();
    delete p.origen.sonidos;
    p.escenas.e01!.recortes = [{ inicio: 0, fin: 1, motivo: "palabras" }];
    expect(seguirSonidos(p)).toBe(p);
  });
});
