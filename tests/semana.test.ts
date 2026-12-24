import { describe, expect, it } from "vitest";
import { EntradaCalendario } from "@/lib/anuncios/esquema";
import { fechaLocal, tuSemana, type DatosSemana } from "@/lib/semana";

/** Lunes 14 de diciembre de 2026 al mediodía, hora local. */
const ahora = new Date(2026, 11, 14, 12);
const vacio: DatosSemana = { ahora, fallidas: [], reconectar: [], campanas: [], programadas: [], recomendaciones: [], mejor: null };
const entrada = (id: string, fecha: string, hecho = false) => EntradaCalendario.parse({ id, conceptoId: "c1", ubicacion: "tiktok-infeed", fecha, hecho });
const campana = (calendario: EntradaCalendario[], estado = "activa") => ({ id: "k", nombre: "Navidad", estado, calendario, conceptos: [{ id: "c1", nombre: "Pan dulce" }] });
const publicacion = { id: "p", proyectoId: "x", titulo: "Pan", cuenta: "@pan" };

describe("tu semana", () => {
  it("sin nada pendiente no hay puntos", () => {
    expect(tuSemana(vacio)).toEqual([]);
  });

  it("ordena: arreglar, calendario, programadas, mejoras y repetir", () => {
    const puntos = tuSemana({
      ...vacio,
      mejor: { titulo: "Pan" },
      recomendaciones: [{ proyecto: { id: "x", nombre: "Pan" }, recomendacion: { titulo: "Falta música" }, mas: 2 }],
      programadas: [{ ...publicacion, programada: new Date(2026, 11, 16, 9) }],
      campanas: [campana([entrada("e1", "2026-12-14")])],
      reconectar: [{ id: "c", cuenta: "@pan" }],
      fallidas: [{ ...publicacion, actualizado: new Date(2026, 11, 13) }],
    });
    expect(puntos.map((p) => p.tipo)).toEqual(["arreglar", "arreglar", "calendario", "programada", "mejora", "repetir"]);
    expect(puntos[2]!.hecho).toEqual({ campanaId: "k", entradaId: "e1" });
    expect(puntos[4]!.frase).toContain("y 2 cosas más");
  });

  it("toma lo de hoy y lo atrasado hasta 14 días, aunque sea de otra semana", () => {
    const puntos = tuSemana({
      ...vacio,
      campanas: [campana([entrada("viejo", "2026-11-29"), entrada("limite", "2026-11-30"), entrada("ayer", "2026-12-13"), entrada("hoy", "2026-12-14"), entrada("manana", "2026-12-15"), entrada("hecha", "2026-12-14", true)])],
    });
    expect(puntos.map((p) => p.hecho!.entradaId)).toEqual(["hoy", "ayer", "limite"]);
    expect(puntos[1]!.frase).toContain("de ayer");
  });

  it("no cuenta campañas archivadas, programadas lejanas o pasadas ni fallos viejos", () => {
    expect(
      tuSemana({
        ...vacio,
        campanas: [campana([entrada("e", "2026-12-14")], "archivada")],
        programadas: [{ ...publicacion, programada: new Date(2026, 11, 30) }, { ...publicacion, id: "q", programada: new Date(2026, 11, 14, 8) }],
        fallidas: [{ ...publicacion, actualizado: new Date(2026, 10, 1) }],
      }),
    ).toEqual([]);
  });

  it("la fecha es la local", () => {
    expect(fechaLocal(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
});

describe("«Mi negocio» en «Hoy»", () => {
  const negocio = { nombre: "Luna", paso: "Tu imagen", href: "/negocios#paso-imagen" };
  const base: DatosSemana = { ahora: new Date(2026, 11, 10), fallidas: [], reconectar: [], campanas: [], programadas: [], recomendaciones: [], mejor: null, negocio };

  it("se dice sólo si no hay nada más urgente", () => {
    expect(tuSemana(base).map((p) => p.id)).toEqual(["negocio"]);
    expect(tuSemana({ ...base, mejor: { titulo: "x" } }).map((p) => p.id)).toEqual(["repetir"]);
    expect(tuSemana({ ...base, negocio: null })).toEqual([]);
  });
});
