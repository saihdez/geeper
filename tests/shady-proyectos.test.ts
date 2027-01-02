import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { guardarCharla, leerCharla } from "@/servicios/shady/historial";
import {
  agregarNota, armarContexto, borrarProyecto, cambiarProyecto, contextoDeProyecto, crearProyecto, editarNota,
  esTexto, leerProyecto, listarProyectos, quitarArchivo, quitarNota, subirArchivo, TOPE_ARCHIVO,
} from "@/servicios/shady/proyectos";

let dir = "";
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-shady-proy-"));
  vi.stubEnv("GEEPER_CONFIG", dir);
});
afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("proyectos de ShadyAI", () => {
  it("crea, renombra, guarda instrucciones y lista", () => {
    const p = crearProyecto("  Mi   canal ");
    expect(p.nombre).toBe("Mi canal");
    cambiarProyecto(p.id, { nombre: "Canal", instrucciones: "Responde breve" });
    expect(leerProyecto(p.id)).toMatchObject({ nombre: "Canal", instrucciones: "Responde breve" });
    expect(listarProyectos()).toMatchObject([{ id: p.id, nombre: "Canal", archivos: 0, notas: 0, tieneInstrucciones: true }]);
    expect(() => crearProyecto("   ")).toThrow();
    expect(() => leerProyecto("../x")).not.toThrow();
  });

  it("sube y quita archivos de texto, con topes", () => {
    const p = crearProyecto("A");
    const con = subirArchivo(p.id, "notas.md", "hola");
    expect(con.archivos).toHaveLength(1);
    const reemplazado = subirArchivo(p.id, "notas.md", "chao");
    expect(reemplazado.archivos).toMatchObject([{ texto: "chao" }]);
    expect(() => subirArchivo(p.id, "x.bin", "a\u0000b")).toThrow();
    expect(() => subirArchivo(p.id, "grande.txt", "x".repeat(TOPE_ARCHIVO + 1))).toThrow();
    expect(quitarArchivo(p.id, reemplazado.archivos[0]!.id).archivos).toHaveLength(0);
    expect(esTexto("código ñ")).toBe(true);
  });

  it("la memoria se agrega, edita y borra", () => {
    const p = crearProyecto("A");
    const m = agregarNota(p.id, " Mi canal es de café ");
    expect(m.memoria[0]!.texto).toBe("Mi canal es de café");
    expect(editarNota(p.id, m.memoria[0]!.id, "De té").memoria[0]!.texto).toBe("De té");
    expect(() => agregarNota(p.id, " ")).toThrow();
    expect(quitarNota(p.id, m.memoria[0]!.id).memoria).toEqual([]);
  });

  it("el contexto junta instrucciones, memoria y archivos, y avisa si recorta", () => {
    const p = crearProyecto("Café");
    cambiarProyecto(p.id, { instrucciones: "Sé breve" });
    agregarNota(p.id, "Tuteo siempre");
    subirArchivo(p.id, "guia.txt", "contenido de la guía");
    const c = contextoDeProyecto(p.id);
    expect(c.recortado).toBe(false);
    expect(c.texto).toContain("Sé breve");
    expect(c.texto).toContain("Tuteo siempre");
    expect(c.texto).toContain("contenido de la guía");
    const largo = armarContexto({ ...leerProyecto(p.id)!, archivos: [{ id: "a", nombre: "g", texto: "z".repeat(5000), subido: "" }] }, 1000);
    expect(largo.recortado).toBe(true);
    expect(largo.texto.length).toBeLessThanOrEqual(1100);
  });

  it("las conversaciones pertenecen al proyecto y, al borrarlo, quedan sueltas", () => {
    const p = crearProyecto("A");
    const c = guardarCharla({ motor: "auto", mensajes: [{ rol: "persona", texto: "hola" }], proyecto: p.id });
    expect(leerCharla(c.id)?.proyecto).toBe(p.id);
    guardarCharla({ id: c.id, motor: "auto", mensajes: [{ rol: "persona", texto: "hola" }] });
    expect(leerCharla(c.id)?.proyecto).toBe(p.id);
    expect(listarProyectos()[0]!.charlas.map((x) => x.id)).toEqual([c.id]);
    borrarProyecto(p.id);
    expect(leerProyecto(p.id)).toBeNull();
    expect(leerCharla(c.id)).toMatchObject({ id: c.id });
    expect(leerCharla(c.id)?.proyecto).toBeUndefined();
  });
});
