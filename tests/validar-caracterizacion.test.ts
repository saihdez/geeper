import { describe, expect, it } from "vitest";
import { validar } from "../buzon/src/validar.js";

const INST = "3f2b8c1e-9a4d-4e6f-8b1a-2c3d4e5f6a7b";
const ctx = { version: "0.1.0", plataforma: "linux", modo: "dev" };
const base = { v: 1, tipo: "idea", texto: "hola", instalacion: INST, contexto: ctx };
const trabajo = { tipo: "t", motor: "m", etapa: "e", error: "x" };

const motivo = (x: unknown) => {
  const r = validar(x);
  return r.ok ? "ok" : r.motivo;
};
const conCtx = (extra: Record<string, unknown>, tipo = "idea", texto = "hola") => ({ ...base, tipo, texto, contexto: { ...ctx, ...extra } });

describe("validar: contexto (caracterización)", () => {
  const casos: [string, unknown, string][] = [
    ["contexto no objeto", { ...base, contexto: 3 }, "contexto no es un objeto"],
    ["contexto array", { ...base, contexto: [] }, "contexto no es un objeto"],
    ["campo desconocido", conCtx({ otro: 1 }), "contexto: campo desconocido: otro"],
    ["falta plataforma", { ...base, contexto: { version: "1", modo: "web" } }, "contexto: falta plataforma"],
    ["version vacía", conCtx({ version: "" }), "contexto.version"],
    ["plataforma mala", conCtx({ plataforma: "ios" }), "contexto.plataforma"],
    ["modo malo", conCtx({ modo: "x" }), "contexto.modo"],
    ["pantalla larga", conCtx({ pantalla: "a".repeat(201) }), "contexto.pantalla"],
    ["pantalla ok", conCtx({ pantalla: "a".repeat(200) }), "ok"],
    ["tarjeta larga", conCtx({ tarjeta: "a".repeat(81) }), "contexto.tarjeta"],
    ["tarjeta ok", conCtx({ tarjeta: "RTX" }), "ok"],
    ["valoracion mala", conCtx({ valoracion: "regular" }), "contexto.valoracion"],
    ["valoracion bien", conCtx({ valoracion: "bien" }), "ok"],
    ["valoracion mal", conCtx({ valoracion: "mal" }), "ok"],
    ["trabajo no objeto", conCtx({ trabajo: "x" }), "contexto.trabajo"],
    ["trabajo sin clave", conCtx({ trabajo: { tipo: "t", motor: "m", etapa: "e" } }), "contexto.trabajo: falta error"],
    ["trabajo con extra", conCtx({ trabajo: { ...trabajo, z: 1 } }), "contexto.trabajo: campo desconocido: z"],
    ["trabajo tipo no texto", conCtx({ trabajo: { ...trabajo, tipo: 1 } }), "contexto.trabajo"],
    ["trabajo error largo", conCtx({ trabajo: { ...trabajo, error: "a".repeat(601) } }), "contexto.trabajo"],
    ["trabajo etapa larga", conCtx({ trabajo: { ...trabajo, etapa: "a".repeat(201) } }), "contexto.trabajo"],
    ["trabajo motor largo", conCtx({ trabajo: { ...trabajo, motor: "a".repeat(81) } }), "contexto.trabajo"],
    ["trabajo ok", conCtx({ trabajo }), "ok"],
    ["uso fuera de uso", conCtx({ uso: {} }), "contexto.uso sólo va en los conteos"],
    ["uso faltante", conCtx({}, "uso", ""), "faltan los conteos"],
    ["uso no objeto", conCtx({ uso: [] }, "uso", ""), "contexto.uso"],
    ["uso clave larga", conCtx({ uso: { ["k".repeat(81)]: { hechos: 1, fallidos: 0 } } }, "uso", ""), "contexto.uso"],
    ["uso valor no objeto", conCtx({ uso: { a: 1 } }, "uso", ""), "contexto.uso"],
    ["uso falta fallidos", conCtx({ uso: { a: { hechos: 1 } } }, "uso", ""), "contexto.uso: falta fallidos"],
    ["uso extra", conCtx({ uso: { a: { hechos: 1, fallidos: 0, q: 1 } } }, "uso", ""), "contexto.uso: campo desconocido: q"],
    ["uso negativo", conCtx({ uso: { a: { hechos: -1, fallidos: 0 } } }, "uso", ""), "contexto.uso"],
    ["uso decimal", conCtx({ uso: { a: { hechos: 1, fallidos: 0.5 } } }, "uso", ""), "contexto.uso"],
    ["uso etapa mala", conCtx({ uso: { a: { hechos: 1, fallidos: 0, etapa: "e".repeat(201) } } }, "uso", ""), "contexto.uso"],
    ["uso ok", conCtx({ uso: { a: { hechos: 1, fallidos: 0, etapa: "e" }, b: { hechos: 0, fallidos: 0 } } }, "uso", ""), "ok"],
  ];
  for (const [nombre, entrada, esperado] of casos) it(nombre, () => expect(motivo(entrada)).toBe(esperado));
});

describe("validar: mensaje (caracterización)", () => {
  const casos: [string, unknown, string][] = [
    ["no objeto", null, "no es un objeto"],
    ["falta texto", { v: 1, tipo: "idea", instalacion: INST, contexto: ctx }, "falta texto"],
    ["v malo", { ...base, v: 2 }, "v"],
    ["tipo malo", { ...base, tipo: "x" }, "tipo"],
    ["texto largo", { ...base, texto: "a".repeat(4001) }, "texto"],
    ["voto con texto", { ...base, tipo: "voto", ref: 1 }, "texto va vacío en un voto y en los conteos"],
    ["contacto malo", { ...base, contacto: "a".repeat(201) }, "contacto"],
    ["instalacion mala", { ...base, instalacion: "nope" }, "instalacion"],
    ["ref sin voto", { ...base, ref: 1 }, "ref"],
    ["voto sin ref", { ...base, tipo: "voto", texto: "" }, "ref"],
    ["voto ok", { ...base, tipo: "voto", texto: "", ref: 3 }, "ok"],
    ["adjunto con voto", { ...base, tipo: "gusto", adjunto: { formato: "md", texto: "x" } }, "adjunto sólo va con un fallo, una idea o una duda"],
    ["adjunto no objeto", { ...base, adjunto: 1 }, "adjunto"],
    ["adjunto extra", { ...base, adjunto: { formato: "md", texto: "x", z: 1 } }, "adjunto: campo desconocido: z"],
    ["adjunto formato malo", { ...base, adjunto: { formato: "exe", texto: "x" } }, "adjunto"],
    ["adjunto vacío", { ...base, adjunto: { formato: "md", texto: "" } }, "adjunto"],
    ["adjunto largo", { ...base, adjunto: { formato: "md", texto: "x".repeat(20_001) } }, "adjunto"],
    ["adjunto ok", { ...base, tipo: "error", adjunto: { formato: "log", texto: "x" } }, "ok"],
    ["idea ok con contacto", { ...base, contacto: "a@b.c" }, "ok"],
  ];
  for (const [nombre, entrada, esperado] of casos) it(nombre, () => expect(motivo(entrada)).toBe(esperado));
});
