import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Concepto, datosVacios, DatosCampana } from "@/lib/anuncios/esquema";
import { hablaDePrecio, reglasDe, SIN_REGLAS, type ReglasPerfil } from "@/lib/anuncios/reglas-perfil";
import { CLAVE_PRECIOS, revisar } from "@/lib/anuncios/revision";
import { aplicarMemoria, conLoQueNoDice, loQueNoDice, Memoria, memoriaVacia } from "@/lib/memoria";
import { accionMemoria, contextoNegocio } from "@/lib/memoria-disco";
import { cambiarNegocios, leerNegocios } from "@/lib/perfil-disco";
import { reglasDeCampana } from "@/servicios/anuncios/reglas";

const HOY = "2026-12-29";
const conVoz = (nunca: string[], precios?: Memoria["precios"]) => Memoria.parse({ voz: { suena: [], usa: [], nunca }, ...(precios ? { precios } : {}) });

describe("lo que nunca se dice", () => {
  it("encuentra palabras y frases enteras, sin acentos ni mayúsculas", () => {
    expect(loQueNoDice("Empieza GRATIS hoy", ["gratis"])).toEqual(["gratis"]);
    expect(loQueNoDice("Es gratisimo", ["gratis"])).toEqual([]);
    expect(loQueNoDice("Facturas en tiempo real", ["tiempo real"])).toEqual(["tiempo real"]);
  });
  it("con * al final vale cualquier terminación", () => {
    expect(loQueNoDice("Vamos a revolucionar tu negocio", ["revolucion*"])).toEqual(["revolucion*"]);
    expect(loQueNoDice("Una revolución", ["revolucion*"])).toEqual(["revolucion*"]);
    expect(loQueNoDice("Evolución", ["revolucion*"])).toEqual([]);
  });
  it("con signos se busca tal cual: «#1» no es cualquier 1", () => {
    expect(loQueNoDice("Somos el #1 del país", ["#1"])).toEqual(["#1"]);
    expect(loQueNoDice("1 kilo de fresas", ["#1"])).toEqual([]);
    expect(loQueNoDice("Atención 24/7", ["24/7"])).toEqual(["24/7"]);
  });
  it("caben 100 frases de hasta 80 letras y «#1» no se junta con «1»", () => {
    const m = aplicarMemoria(memoriaVacia(), { accion: "voz", voz: { suena: [], usa: [], nunca: ["#1", "1", "gratis", "Gratis"] } }, { id: "x", hoy: HOY });
    expect(m.voz?.nunca).toEqual(["#1", "1", "gratis"]);
    expect(() => Memoria.parse({ voz: { suena: [], usa: [], nunca: Array.from({ length: 100 }, (_, i) => `frase número ${i} ${"x".repeat(50)}`) } })).not.toThrow();
  });
  it("conLoQueNoDice arma un contexto mínimo sin datos del negocio", () => {
    expect(conLoQueNoDice(null, [], "Farol")).toBeNull();
    const c = conLoQueNoDice(null, ["gratis"], "Farol")!;
    expect(c.datos).toEqual({ nunca_diria: ["gratis"] });
    expect(c.nunca).toEqual(["gratis"]);
  });
});

describe("reglas de los perfiles", () => {
  it("junta las del negocio y las de su empresa, sin repetir; el chequeo de precios toma el plazo más corto", () => {
    const r = reglasDe([
      { nombre: "Farol", memoria: conVoz(["gratis", "SINPE Móvil"], { revisar: true, lugares: ["farol.cr/precios"], dias: 14 }) },
      { nombre: "Dimerso", memoria: conVoz(["Gratis", "el mejor"], { revisar: true, lugares: ["dimerso.com/precios", "farol.cr/precios"], dias: 7 }) },
    ]);
    expect(r.nunca).toEqual([{ texto: "gratis", de: "Farol" }, { texto: "SINPE Móvil", de: "Farol" }, { texto: "el mejor", de: "Dimerso" }]);
    expect(r.precios).toEqual({ de: ["Farol", "Dimerso"], lugares: ["farol.cr/precios", "dimerso.com/precios"], dias: 7 });
  });
  it("sin «revisar» no hay chequeo de precios", () => {
    expect(reglasDe([{ nombre: "A", memoria: conVoz([], { revisar: false, lugares: ["x"], dias: 3 }) }]).precios).toBeNull();
  });
  it("reconoce un precio en cualquier moneda", () => {
    for (const t of ["Desde ₡5.000 al mes", "Solo $9.99", "9,99 €", "5000 colones", "15 USD", "3 500 al mes", "Mira el precio", "¿Cuánto cuesta?"]) expect(hablaDePrecio(t), t).toBe(true);
    for (const t of ["Pide el tuyo hoy", "Abrimos 7 días", "Farol entra por facturación"]) expect(hablaDePrecio(t), t).toBe(false);
  });
});

function campana(guion: string) {
  const d = datosVacios();
  d.brief.ubicaciones = ["youtube-shorts"];
  d.conceptos = [Concepto.parse({ id: "c-a", nombre: "A", gancho: "Hola", cta: "Prueba", guion: `Hola. ${guion} Prueba.` })];
  return DatosCampana.parse(d);
}
const chequeo = (d: DatosCampana, reglas: ReglasPerfil, id: string, hoy = HOY) => revisar(d, {}, { reglas, hoy }).conceptos[0]!.copy.find((c) => c.id === id);

describe("revisión con las reglas del perfil", () => {
  const reglas: ReglasPerfil = { nunca: [{ texto: "gratis", de: "Farol" }], precios: { de: ["Dimerso"], lugares: ["dimerso.com/precios"], dias: 7 } };

  it("sin reglas no agrega chequeos (las campañas de siempre quedan igual)", () => {
    const d = campana("Empieza gratis por ₡0.");
    expect(chequeo(d, SIN_REGLAS, "nunca")).toBeUndefined();
    expect(chequeo(d, SIN_REGLAS, "precios")).toBeUndefined();
  });
  it("falla si usa una frase prohibida y dice de qué perfil sale", () => {
    const c = chequeo(campana("Empieza gratis."), reglas, "nunca")!;
    expect(c.estado).toBe("fail");
    expect(c.evidencia).toContain("«gratis» (lo anotó Farol)");
    expect(chequeo(campana("Prueba 30 días."), reglas, "nunca")!.estado).toBe("pass");
  });
  it("revisa también los textos en pantalla del video", () => {
    const d = campana("Prueba 30 días.");
    d.conceptos[0]!.proyectoId = "p1";
    const info = { p1: { id: "p1", slug: "p1", nombre: "x", formato: "9:16" as const, estado: "entregado", versionActual: 1, plataformas: [], comercial: true, sinteticos: [], textosEnPantalla: ["¡Gratis!"], ctaPlantilla: "", render: null, ocupado: false } };
    expect(revisar(d, info, { reglas, hoy: HOY }).conceptos[0]!.copy.find((c) => c.id === "nunca")!.estado).toBe("fail");
  });
  it("un precio pide compararlo; marcado hace menos del plazo pasa, y vencido se vuelve a pedir", () => {
    const d = campana("Desde ₡5.000 al mes.");
    const sin = chequeo(d, reglas, "precios")!;
    expect(sin.estado).toBe("unknown");
    expect(sin.clave).toBe(CLAVE_PRECIOS);
    expect(sin.evidencia).toContain("«dimerso.com/precios»");
    d.manuales[CLAVE_PRECIOS] = { estado: "pass", evidencia: "Coinciden", fecha: "2026-12-25" };
    expect(chequeo(d, reglas, "precios")!.estado).toBe("pass");
    const viejo = chequeo(d, reglas, "precios", "2027-01-05")!;
    expect(viejo.estado).toBe("unknown");
    expect(viejo.evidencia).toContain("hace 11 días");
    d.manuales[CLAVE_PRECIOS] = { estado: "fail", evidencia: "No coincide en Stripe", fecha: HOY };
    expect(chequeo(d, reglas, "precios")!.estado).toBe("fail");
  });
  it("sin precio en el texto no hay chequeo de precios", () => {
    expect(chequeo(campana("Pide el tuyo."), reglas, "precios")).toBeUndefined();
  });
});

describe("de qué perfiles salen (en disco)", () => {
  let dir = "";
  const previo = process.env.GEEPER_DATA;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-reglas-"));
    process.env.GEEPER_DATA = dir;
  });
  afterEach(() => {
    if (previo === undefined) delete process.env.GEEPER_DATA;
    else process.env.GEEPER_DATA = previo;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("un producto cumple lo de su empresa; un cliente no hereda nada", async () => {
    cambiarNegocios({ accion: "guardar", datos: { nombre: "Dimerso", preset: "tecnologia", enlace: "https://dimerso.com" } });
    const dimerso = leerNegocios().negocios[0]!.id;
    cambiarNegocios({ accion: "guardar", datos: { nombre: "Farol", preset: "tecnologia", enlace: "https://farol.cr", empresa: dimerso } });
    cambiarNegocios({ accion: "guardar", datos: { nombre: "Salón Lía", preset: "belleza", enlace: "https://lia.example", clienteDe: dimerso } });
    const id = (nombre: string) => leerNegocios().negocios.find((n) => n.nombre === nombre)!.id;
    await accionMemoria(dimerso, { accion: "voz", voz: { suena: [], usa: [], nunca: ["el mejor"] } });
    await accionMemoria(dimerso, { accion: "precios", precios: { revisar: true, lugares: ["dimerso.com/precios"], dias: 7 } });
    await accionMemoria(id("Farol"), { accion: "voz", voz: { suena: [], usa: [], nunca: ["gratis"] } });

    const farol = reglasDeCampana({ negocioId: id("Farol"), productoDimerso: null, marca: "" });
    expect(farol.nunca.map((n) => `${n.texto}·${n.de}`)).toEqual(["gratis·Farol", "el mejor·Dimerso"]);
    expect(farol.precios?.lugares).toEqual(["dimerso.com/precios"]);

    const lia = reglasDeCampana({ negocioId: id("Salón Lía"), productoDimerso: null, marca: "" });
    expect(lia).toEqual(SIN_REGLAS);

    // Sin negocio elegido, el que se llama como la marca.
    expect(reglasDeCampana({ negocioId: null, productoDimerso: null, marca: "farol" }).nunca).toHaveLength(2);

    // Lo que escribe la IA para Farol tampoco dice lo que Dimerso nunca dice.
    expect(contextoNegocio(leerNegocios().negocios.find((n) => n.nombre === "Farol")!, "guion")?.nunca).toEqual(["gratis", "el mejor"]);
  });
});
