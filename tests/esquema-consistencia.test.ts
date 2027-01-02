/** erroresDeConsistencia: cada regla, con su mensaje y el orden en que salen (lo fija antes de reorganizar la función). */
import { describe, expect, it } from "vitest";
import { erroresDeConsistencia, pista, type Proyecto } from "@/lib/esquema";
import { proyectoDePrueba } from "./fixtures";

const errores = (cambiar: (p: Proyecto) => void) => {
  const p = proyectoDePrueba();
  cambiar(p);
  return erroresDeConsistencia(p);
};

describe("erroresDeConsistencia", () => {
  it("un proyecto sano no tiene errores", () => {
    expect(erroresDeConsistencia(proyectoDePrueba())).toEqual([]);
  });

  it("pistas: faltan, repetidas o con el tipo equivocado", () => {
    expect(errores((p) => (p.pistas = p.pistas.filter((x) => x.id !== "voz")))).toEqual(["Falta la pista «voz»"]);
    expect(errores((p) => p.pistas.push({ id: "visual", tipo: "video", clips: [] }))).toEqual(["Hay pistas repetidas"]);
    expect(errores((p) => (pista(p, "voz").tipo = "video"))[0]).toBe("La pista «voz» debe ser de audio");
  });

  it("clips: repetidos, sin asset, de tipo cruzado, fuera del asset y en pistas libres sin inicio", () => {
    expect(errores((p) => (pista(p, "voz").clips[0]!.id = "vis-e01"))).toEqual(["Clip repetido: vis-e01"]);
    expect(errores((p) => (pista(p, "visual").clips[0]!.asset = "nada"))).toEqual(["El clip vis-e01 apunta a un asset que no existe: nada"]);
    expect(errores((p) => (pista(p, "visual").clips[0]!.asset = "voz"))).toEqual(["El clip vis-e01 es de video pero su asset es audio"]);
    expect(errores((p) => (pista(p, "voz").clips[0]!.asset = "clip-01"))).toEqual(["El clip voz-e01 es de audio pero su asset no"]);
    expect(errores((p) => (pista(p, "voz").clips[0]!.rango.duracion = 12))).toEqual(["El clip voz-e01 se sale del asset (12.00 s > 9.00 s)"]);
    expect(errores((p) => p.pistas.push({ id: "capa", tipo: "video", clips: [{ id: "c1", asset: "clip-01", rango: { inicio: 0, duracion: 1 } }] }))).toEqual([
      "El clip c1 está en la pista libre «capa» y no dice dónde empieza (inicio)",
    ]);
    expect(errores((p) => p.pistas.push({ id: "fx", tipo: "audio", clips: [{ id: "c1", asset: "voz", rango: { inicio: 8, duracion: 2 }, inicio: 0 }] }))).toEqual([
      "El clip c1 se sale del asset (10.00 s > 9.00 s)",
    ]);
  });

  it("textos repetidos", () => {
    const t = { id: "t1", texto: "Hola", inicio: 0, duracion: 1, estilo: "rotulo" as const, posicion: "arriba" as const };
    expect(errores((p) => (p.textos = [t, t]))).toEqual(["Texto repetido: t1"]);
  });

  it("escenas: orden distinto, sin escena válida, repetidas o fuera de la línea de tiempo", () => {
    expect(errores((p) => pista(p, "visual").clips.reverse())).toEqual(["Las pistas visual y voz deben tener un clip por escena, en el mismo orden"]);
    expect(errores((p) => {
      pista(p, "visual").clips[0]!.escena = "zzz";
      pista(p, "voz").clips[0]!.escena = "zzz";
    })).toEqual(["Clip de voz sin escena válida: zzz", "La escena e01 no está en la línea de tiempo"]);
    expect(errores((p) => {
      pista(p, "visual").clips[1]!.escena = "e01";
      pista(p, "voz").clips[1]!.escena = "e01";
    })).toEqual(["Escena usada dos veces: e01", "La escena e02 no está en la línea de tiempo"]);
  });

  it("recortes: vacíos o que dejan la escena sin voz", () => {
    expect(errores((p) => (p.escenas.e01!.recortes = [{ inicio: 1, fin: 1, motivo: "palabras" }]))).toEqual(["Recorte vacío en e01: 1–1"]);
    expect(errores((p) => (p.escenas.e01!.recortes = [{ inicio: 0, fin: 3, motivo: "silencio" }]))).toEqual([
      "Los recortes de e01 dejan la escena vacía: quita la escena en vez de recortarla entera",
    ]);
  });

  it("correcciones fuera de rango", () => {
    expect(errores((p) => (p.escenas.e02!.correcciones = [{ desde: 2, hasta: 9, texto: "x" }] as never))).toEqual(["Corrección fuera de rango en e02: [2, 9)"]);
  });

  it("varios errores salen en el orden de las reglas", () => {
    const lista = errores((p) => {
      p.pistas = p.pistas.filter((x) => x.id !== "voz");
      pista(p, "visual").clips[0]!.asset = "nada";
      p.escenas.e03!.correcciones = [{ desde: 5, hasta: 1, texto: "x" }] as never;
    });
    expect(lista).toEqual(["Falta la pista «voz»", "El clip vis-e01 apunta a un asset que no existe: nada", "Corrección fuera de rango en e03: [5, 1)"]);
  });
});
