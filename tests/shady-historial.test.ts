import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { conectoresDeClaude, leerEncabezado } from "@/servicios/shady/complementos";
import { aQuitar, categoriaDe, PARECIDAS, parecidasPresentes, resumenDe } from "@/servicios/shady/catalogo";
import resumenes from "@/servicios/shady/skills-es.json";
import { borrarCharla, cambiarCharla, guardarCharla, leerCharla, leerMarcas, listarCharlas, marcarTarea, olvidarTarea, tituloDe } from "@/servicios/shady/historial";

let dir = "";
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-shady-hist-"));
  vi.stubEnv("GEEPER_CONFIG", dir);
});
afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("historial de ShadyAI", () => {
  it("el título sale del primer mensaje, en una línea", () => {
    expect(tituloDe("  hola\n\nmundo ")).toBe("hola mundo");
    expect(tituloDe("")).toBe("Conversación nueva");
    expect(tituloDe("x".repeat(80))).toHaveLength(58);
  });

  it("guarda, sigue, fija, renombra y borra una charla", () => {
    const c = guardarCharla({ motor: "auto", mensajes: [{ rol: "persona", texto: "Ideas para un video de café" }] });
    expect(c.titulo).toBe("Ideas para un video de café");
    const seguida = guardarCharla({ id: c.id, motor: "auto", mensajes: [{ rol: "persona", texto: "Ideas para un video de café" }, { rol: "ia", texto: "Tres ideas…" }] });
    expect(seguida.titulo).toBe(c.titulo);
    expect(leerCharla(c.id)?.mensajes).toHaveLength(2);
    cambiarCharla(c.id, { fijada: true, titulo: "Café" });
    expect(listarCharlas()[0]).toMatchObject({ id: c.id, titulo: "Café", fijada: true, mensajes: 2 });
    borrarCharla(c.id);
    expect(listarCharlas()).toEqual([]);
  });

  it("no acepta ids raros", () => {
    expect(() => cambiarCharla("../../etc", { fijada: true })).toThrow();
    expect(() => marcarTarea("../x", { fijada: true })).toThrow();
  });

  it("marca y olvida tareas", () => {
    marcarTarea("4d304dbceb", { fijada: true });
    marcarTarea("4d304dbceb", { titulo: "Nivel de razonamiento" });
    expect(leerMarcas()["4d304dbceb"]).toEqual({ fijada: true, titulo: "Nivel de razonamiento" });
    olvidarTarea("4d304dbceb");
    expect(leerMarcas()).toEqual({});
  });
});

describe("complementos", () => {
  it("lee el encabezado de un SKILL.md", () => {
    expect(leerEncabezado('---\nname: tdd\ndescription: "Pruebas primero"\n---\n# TDD')).toEqual({ nombre: "tdd", descripcion: "Pruebas primero", manual: false });
    expect(leerEncabezado("# sin encabezado")).toBeNull();
  });

  it("lee descripciones en varias líneas y las skills que sólo corren a mano", () => {
    const texto = "---\nname: console-mod\ndescription: >-\n  Mod Maker. Describe un cambio\n  y Claude lo arma.\ndisable-model-invocation: true\n---\n";
    expect(leerEncabezado(texto)).toEqual({ nombre: "console-mod", descripcion: "Mod Maker. Describe un cambio y Claude lo arma.", manual: true });
  });

  it("pone cada skill en su categoría, con frase en español", () => {
    expect(categoriaDe("blender-rendering")).toBe("tresd");
    expect(categoriaDe("mattpocock-skills:tdd")).toBe("pruebas");
    expect(categoriaDe("trader-news")).toBe("bolsa");
    expect(categoriaDe("una-que-no-conozco")).toBe("otras");
    expect(resumenDe("founder-cfo")).toMatch(/cuentas/);
  });

  it("todas las skills con frase en español tienen categoría propia", () => {
    const sinCategoria = Object.keys(resumenes).filter((n) => categoriaDe(n) === "otras");
    expect(sinCategoria).toEqual([]);
  });

  it("muestra sólo los grupos repetidos que están instalados", () => {
    const g = parecidasPresentes(["tdd", "tdd-workflow", "handoff", "animate", "motion-patterns"]);
    expect(g.map((x) => x.id)).toEqual(["tdd", "animar"]);
    expect(g[1]).toEqual({ id: "animar", skills: ["animate", "motion-patterns"], mejor: "animate", sobran: ["motion-patterns"] });
    for (const grupo of PARECIDAS) {
      expect(grupo.skills).toContain(grupo.mejor);
      for (const s of grupo.sobran) { expect(grupo.skills).toContain(s); expect(s).not.toBe(grupo.mejor); }
    }
  });

  it("limpiar quita las repetidas claras y consolidar deja sólo la mejor", () => {
    const g = parecidasPresentes(["animate", "choreograph", "motion-patterns", "mobile-native", "responsive-ui"]);
    expect(aQuitar(g, "limpiar")).toEqual(["motion-patterns"]);
    expect(aQuitar(g, "consolidar").sort()).toEqual(["choreograph", "motion-patterns", "responsive-ui"]);
    expect(aQuitar(parecidasPresentes(["animate"]), "consolidar")).toEqual([]);
  });

  it("lee claude mcp list sin los comandos", () => {
    const salida = "Checking MCP server health…\n\nclaude.ai Claude Docs: https://x - ✔ Connected\nnemotron: node /home/u/server.mjs --key abc - ✔ Connected\nroto: npx algo - ✗ Failed to connect\n";
    const c = conectoresDeClaude(salida);
    expect(c.map((x) => [x.nombre, x.conectado])).toEqual([["Claude Docs", true], ["nemotron", true], ["roto", false]]);
    expect(JSON.stringify(c)).not.toMatch(/server\.mjs|abc/);
  });
});
