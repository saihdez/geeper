import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { conectoresDeClaude, leerEncabezado } from "@/lib/shady/complementos";
import { borrarCharla, cambiarCharla, guardarCharla, leerCharla, leerMarcas, listarCharlas, marcarTarea, olvidarTarea, tituloDe } from "@/lib/shady/historial";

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
    expect(leerEncabezado('---\nname: tdd\ndescription: "Pruebas primero"\n---\n# TDD')).toEqual({ nombre: "tdd", descripcion: "Pruebas primero" });
    expect(leerEncabezado("# sin encabezado")).toBeNull();
  });

  it("lee claude mcp list sin los comandos", () => {
    const salida = "Checking MCP server health…\n\nclaude.ai Claude Docs: https://x - ✔ Connected\nnemotron: node /home/u/server.mjs --key abc - ✔ Connected\nroto: npx algo - ✗ Failed to connect\n";
    const c = conectoresDeClaude(salida);
    expect(c.map((x) => [x.nombre, x.conectado])).toEqual([["Claude Docs", true], ["nemotron", true], ["roto", false]]);
    expect(JSON.stringify(c)).not.toMatch(/server\.mjs|abc/);
  });
});
