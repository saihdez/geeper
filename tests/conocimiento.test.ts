import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import es from "../mensajes/es.json";
import { contextoPlataforma, documentoPlataforma, opcionesPara, otrasOpciones } from "@/lib/conocimiento";
import { DESTINOS } from "@/lib/destinos";
import { DENTRO_DEL_VIDEO, MAPA, textoMapa } from "@/lib/plataforma-mapa";
import { instrucciones } from "@/lib/programa-chat-texto";
import { promptOrden } from "@/lib/programas-texto";
import { promptCharla } from "@/servicios/shady/texto";

describe("mapa de la plataforma", () => {
  it("cada sección del menú tiene su entrada, con el mismo nombre que ve la persona", () => {
    const titulos = es.destinos as Record<string, { titulo: string }>;
    for (const d of DESTINOS) expect(MAPA[d.id].nombre, d.id).toBe(titulos[d.id]!.titulo);
    expect(Object.keys(MAPA).sort()).toEqual(DESTINOS.map((d) => d.id).sort());
  });

  it("lo de dentro del video tiene ids únicos y palabras con las que pedirlo", () => {
    expect(new Set(DENTRO_DEL_VIDEO.map((h) => h.id)).size).toBe(DENTRO_DEL_VIDEO.length);
    for (const h of DENTRO_DEL_VIDEO) expect(h.palabras.split(" ").length, h.id).toBeGreaterThan(2);
  });

  it("docs/PLATAFORMA.md está al día (si falla: pnpm plataforma:mapa)", () => {
    expect(fs.readFileSync(path.resolve(__dirname, "..", "docs", "PLATAFORMA.md"), "utf8")).toBe(documentoPlataforma());
  });
});

describe("qué usar para cada cosa, en toda la plataforma (sin IA)", () => {
  it.each([
    ["quiero sacar clips de mi directo", "seccion", "clips"],
    ["traducir mi video al inglés", "video", "traducir"],
    ["hacer un logo", "app", "vectorcraft"],
    ["quitar el fondo de una foto", "seccion", "quitarFondo"],
    ["base musical", "app", "loopcraft"],
    ["subir el video a tiktok", "video", "publicar"],
    ["quitar los silencios", "video", "texto"],
    ["editar el video a mano", "seccion", "editarVideo"],
    ["invitación para mi boda", "seccion", "invitaciones"],
    ["una página para mi negocio", "seccion", "webs"],
    ["abrir gimp", "seccion", "programas"],
    ["algo no funciona", "seccion", "sistema"],
    ["logo en 3d animado", "seccion", "escenas3d"],
    ["un avatar que hable", "video", "presentador"],
    ["ordenar mis fuentes", "app", "fontcraft"],
  ])("«%s» → %s %s", (pedido, tipo, id) => {
    expect(opcionesPara(pedido)[0]).toMatchObject({ tipo, id });
  });

  it("una app de Media con sección propia no se repite (PhotoCraft es «Editar una foto»)", () => {
    const ops = opcionesPara("retocar una foto con capas");
    expect(ops.filter((o) => o.id === "photocraft" || o.id === "editarFoto")).toHaveLength(1);
  });

  it("no inventa nada para lo que Geeper no hace", () => {
    expect(opcionesPara("")).toEqual([]);
    expect(opcionesPara("el clima de mañana")).toEqual([]);
  });

  it("lo que ya está en otro lugar no se ofrece como alternativa a sí mismo", () => {
    const otras = otrasOpciones("hacer un logo", "vectorcraft")!;
    expect(otras).not.toContain("VectorCraft");
    expect(otras).toContain("Escenas 3D");
    expect(otrasOpciones("el clima de mañana")).toBeNull();
  });
});

describe("las IAs que hablan con la persona reciben el mapa", () => {
  it("el contexto trae lo que encaja, el mapa entero y las apps, sin pasarse del largo", () => {
    const c = contextoPlataforma({ pedido: "hacer un logo", max: 20000 });
    expect(c.indexOf("Lo que más encaja")).toBe(0);
    expect(c).toContain("Guía de VectorCraft (craft.wiki");
    expect(c).toContain("- Clips (/clips):");
    expect(c).toContain("Dentro de un video abierto");
    expect(c).toContain("- LoopCraft:");
    expect(contextoPlataforma({ max: 500 }).length).toBeLessThanOrEqual(500);
  });

  it("ShadyAI, «Abrir con asistente» y Programas", () => {
    expect(promptCharla([{ rol: "persona", texto: "hola" }]).sistema.length).toBeLessThan(500);
    expect(promptCharla([{ rol: "persona", texto: "¿Cómo uso Geeper?" }, { rol: "persona", texto: "¿Y después?" }]).sistema).toContain(textoMapa(Object.fromEntries(DESTINOS.map((d) => [d.id, d.ruta]))));
    expect(instrucciones("FilmCraft", "/x", null, "- Clips (sección /clips): …")).toContain("Otras partes de Geeper que encajan");
    const p = promptOrden({ programa: "GIMP", comando: "cli-anything-gimp", ayuda: "", pedido: "x", carpeta: "/x", alternativas: "- Quitar el fondo (sección /fondo)" });
    expect(p).toContain("en «imposible» di dónde hacerlo");
    expect(promptOrden({ programa: "GIMP", comando: "c", ayuda: "", pedido: "x", carpeta: "/x" })).not.toContain("imposible» di dónde");
  });
});
