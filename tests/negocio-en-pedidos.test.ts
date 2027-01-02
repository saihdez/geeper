/** Lo guardado del negocio en cada pedido a la IA: sin nada, el pedido queda como siempre. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DatosCampana } from "@/lib/anuncios/esquema";
import { construirPrompt } from "@/servicios/anuncios/ideas";
import { datosIdea } from "@/servicios/anuncios/prelanzamiento/junta";
import { promptGanchos } from "@/servicios/ganchos";
import { promptGuion } from "@/servicios/guion";
import { promptIdeas } from "@/servicios/ideas-tema";
import { aplicarMemoria, memoriaVacia, resumenNegocio, sinLoQueNoDice, temasPropios, type AccionMemoria, type ContextoNegocio, type ParaQue } from "@/lib/memoria";
import { accionMemoria, contextoNegocio, leerMemoria, negocioDeMarca } from "@/lib/memoria-disco";
import { armarMensajes, promptMensajes } from "@/servicios/mensajes-clientes-ia";
import { cambiarNegocios, leerNegocios } from "@/lib/perfil-disco";
import { promptPublicacion } from "@/servicios/texto-publicacion";
import { promptTitulos } from "@/servicios/titulos";
import { promptTraduccion } from "@/servicios/traducir";

let dir = "";
const previo = process.env.GEEPER_DATA;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-pedidos-"));
  process.env.GEEPER_DATA = dir;
});
afterEach(() => {
  if (previo === undefined) delete process.env.GEEPER_DATA;
  else process.env.GEEPER_DATA = previo;
  fs.rmSync(dir, { recursive: true, force: true });
});

async function negocio(nombre: string, cambios: AccionMemoria[]) {
  const id = cambiarNegocios({ accion: "guardar", datos: { nombre, preset: "belleza", enlace: "x" } }).activo!;
  for (const c of cambios) await accionMemoria(id, c);
  return leerNegocios().negocios.find((n) => n.id === id)!;
}

const mpt = { video_language: "es", paragraph_number: 1 } as Parameters<typeof promptGuion>[1];
const campana = DatosCampana.parse({});
const FILAS: [string, ParaQue, (c: ContextoNegocio | null) => string, string][] = [
  ["guion", "guion", (c) => promptGuion("Cortes", mpt, c), "Corte a $10"],
  ["publicación", "publicacion", (c) => promptPublicacion({ red: "youtube", guion: "Hola", nombre: "v", duracion: 30, contexto: c }), "Corte a $10"],
  ["mensajes", "mensajes", (c) => promptMensajes({ guion: "Hola", contexto: c }), "Corte a $10"],
  ["ganchos", "ganchos", (c) => promptGanchos({ texto: "Hola", canal: null, idioma: "es", react: false, contexto: c }), "cercano"],
  ["títulos", "ganchos", (c) => promptTitulos({ tema: "t", guion: "Hola", formato: "9:16", contexto: c }), "cercano"],
  ["temas", "temas", (c) => promptIdeas(["uno"], c), "mamás con poco tiempo"],
  ["anuncios", "anuncios", (c) => construirPrompt(campana, [], null, null, c).usuario, "cercano"],
];
const LLENO: AccionMemoria[] = [
  { accion: "dato", texto: "Corte a $10", tipo: "precio" },
  { accion: "dato", texto: "Dos por uno viejo", tipo: "oferta", vence: "2020-01-01" },
  { accion: "voz", voz: { suena: ["cercano"], usa: [], nunca: ["barato"] } },
  { accion: "diferencia", diferencia: { aQuien: "mamás con poco tiempo" } } as AccionMemoria,
];

describe("cada pedido", () => {
  it.each(FILAS)("%s: sin datos es igual que siempre; con datos aparecen, sin lo vencido ni lo de otro negocio", async (_n, para, pedido, esperado) => {
    const vacio = await negocio("Sin nada", []);
    expect(contextoNegocio(vacio, para)).toBeNull();
    const base = pedido(null);
    expect(pedido(contextoNegocio(vacio, para))).toBe(base);

    const luna = await negocio("Luna", LLENO);
    await negocio("Sol", [{ accion: "dato", texto: "Secreto de Sol", tipo: "precio" }, { accion: "voz", voz: { suena: ["serio"], usa: [], nunca: [] } }]);
    const con = pedido(contextoNegocio(luna, para));
    expect(con).toContain(esperado);
    expect(con).not.toMatch(/Dos por uno viejo|Secreto de Sol|serio/);
  });
});

describe("además", () => {
  it("un precio guardado no cuenta como inventado en los mensajes", async () => {
    const c = contextoNegocio(await negocio("Luna", LLENO), "mensajes");
    const crudo = JSON.stringify({ mensajes: Array(3).fill({ asunto: "Hola", correo: "Corte a $10", whatsapp: "Ven" }) });
    expect(() => armarMensajes(crudo, { guion: "Hola" })).toThrow();
    expect(armarMensajes(crudo, { guion: "Hola", contexto: c })).toHaveLength(3);
  });
  it("lo que «nunca dirías»: un reintento y, si vuelve, se avisa", async () => {
    const salidas = ["muy barato", "buen precio"];
    expect(await sinLoQueNoDice(["barato"], async () => salidas.shift()!, (t) => t)).toEqual({ resultado: "buen precio" });
    expect((await sinLoQueNoDice(["barato"], async () => "Barato", (t) => t)).aviso).toContain("«barato»");
  });
  it("el panel de compradores recibe lo del dueño marcado como suyo", () => {
    expect(datosIdea(campana, null)).not.toHaveProperty("lo_que_dice_el_dueno");
    expect(datosIdea(campana, null, { a_quien_ayuda: "x" })).toHaveProperty("lo_que_dice_el_dueno");
  });
  it("la IA sabe de qué empresa es un producto, sin recibir los datos de la empresa ni de sus hermanos", async () => {
    const dimerso = await negocio("Dimerso", [{ accion: "dato", texto: "Secreto de Dimerso", tipo: "precio" }]);
    const alta = (nombre: string) => cambiarNegocios({ accion: "guardar", datos: { nombre, preset: "belleza", enlace: "x", empresa: dimerso.id } }).activo!;
    const farol = alta("Farol");
    await accionMemoria(alta("Booka"), { accion: "dato", texto: "Secreto de Booka", tipo: "precio" });
    const c = contextoNegocio({ id: farol, nombre: "Farol" }, "guion");
    expect(c?.datos).toEqual({ marca: "Farol", es_un_producto_de: "Dimerso" });
    expect(contextoNegocio(dimerso, "guion")?.datos).toMatchObject({ sus_productos: ["Farol", "Booka"] });
    expect(JSON.stringify(contextoNegocio(dimerso, "guion"))).not.toContain("Secreto de Booka");
    expect(contextoNegocio({ id: farol, nombre: "Farol" }, "temas")).toBeNull();
  });
  it("una campaña toma sólo el negocio que se llama como su marca", async () => {
    await negocio("Café Luna", []);
    expect(negocioDeMarca("cafe luna")?.nombre).toBe("Café Luna");
    expect(negocioDeMarca("Otra")).toBeNull();
    expect(negocioDeMarca("")).toBeNull();
  });
  it("las palabras que se escriben así van a la traducción y no al guion", async () => {
    const p = { idioma: "en" as const, tema: "t", escenas: [], textos: [] };
    expect(promptTraduccion({ ...p, palabras: [] })).toBe(promptTraduccion(p));
    expect(promptTraduccion({ ...p, palabras: ["Doña Mari"] })).toContain("Doña Mari");
    const m = aplicarMemoria(memoriaVacia(), { accion: "palabras", palabras: ["Doña Mari"] }, { id: "a", hoy: "2026-12-10" });
    expect(m.palabras).toEqual(["Doña Mari"]);
    const n = await negocio("Luna", [{ accion: "palabras", palabras: ["Doña Mari"] }]);
    expect(contextoNegocio(n, "guion")).toBeNull();
  });
});

describe("ideas y resumen", () => {
  it("los temas propios salen de lo que te hace diferente; sin los campos, ninguno", () => {
    expect(temasPropios(undefined)).toEqual([]);
    expect(temasPropios({ aQuien: "mamás", cuesta: "peinarse" } as Parameters<typeof temasPropios>[0])).toEqual(["Cómo resolvemos esto: peinarse", "Para quién es: mamás"]);
  });
  it("una idea no se anota dos veces, sin distinguir mayúsculas ni acentos", async () => {
    const n = await negocio("Luna", [
      { accion: "idea", texto: "Cómo cuidar el pelo", origen: "escrita" },
      { accion: "idea", texto: "como cuidar el PELO", origen: "temas" },
    ]);
    expect(leerMemoria(n.id).memoria.ideas).toHaveLength(1);
  });
  it("el resumen sólo lleva lo guardado y vigente", async () => {
    const n = await negocio("Luna", LLENO);
    const texto = resumenNegocio({ nombre: n.nombre, tipo: "Belleza" }, leerMemoria(n.id).memoria, "2026-12-10");
    expect(texto).toContain("Corte a $10");
    expect(texto).not.toContain("Dos por uno viejo");
    expect(texto).not.toContain("Ciudad");
  });
});
