import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { consultaSlash, filtrarSkills } from "@/components/shady-skills";
import { leerSkill } from "@/servicios/shady/complementos";
import { pedidoCodexConSkill, sistemaConSkill, skillDelMensaje } from "@/servicios/shady/texto";

const s = (nombre: string, resumen: string | null = null) => ({ nombre, resumen, descripcion: "", manual: false });

describe("autocompletado de /", () => {
  it("sólo se abre al empezar con / y antes del primer espacio", () => {
    expect(consultaSlash("/")).toBe("");
    expect(consultaSlash("/Rev")).toBe("rev");
    expect(consultaSlash("/review algo")).toBeNull();
    expect(consultaSlash("hola /review")).toBeNull();
  });

  it("primero las que empiezan igual, después las que lo contienen", () => {
    const lista = [s("code-review"), s("review-animations"), s("tdd", "Revisar pruebas primero"), s("api-design", "Diseñar las rutas de una API")];
    expect(filtrarSkills(lista, "review").map((x) => x.nombre)).toEqual(["review-animations", "code-review"]);
    expect(filtrarSkills(lista, "rev").map((x) => x.nombre)).toEqual(["review-animations", "code-review", "tdd"]);
    expect(filtrarSkills(lista, "", 2)).toHaveLength(2);
  });
});

describe("skills en la charla", () => {
  it("reconoce /nombre al empezar el mensaje", () => {
    expect(skillDelMensaje("/grill-me mi plan es este")).toEqual({ nombre: "grill-me", resto: "mi plan es este" });
    expect(skillDelMensaje("  /tdd")).toEqual({ nombre: "tdd", resto: "" });
    expect(skillDelMensaje("hola /tdd")).toBeNull();
    expect(skillDelMensaje("/ruta/a/archivo")).toBeNull();
  });

  it("suma las instrucciones al sistema y guía a Codex hasta el archivo", () => {
    const sis = sistemaConSkill("Eres ShadyAI.", { nombre: "tdd", instrucciones: "Escribe la prueba primero." });
    expect(sis).toContain("Eres ShadyAI.");
    expect(sis).toContain("Escribe la prueba primero.");
    expect(pedidoCodexConSkill("/tdd arregla el login", "/c/tdd/SKILL.md")).toBe("Usa la skill «tdd»: lee y sigue /c/tdd/SKILL.md.\n\narregla el login");
    expect(pedidoCodexConSkill("arregla el login", "/c/tdd/SKILL.md")).toBe("arregla el login");
    expect(pedidoCodexConSkill("/no-existe hola", null)).toBe("/no-existe hola");
  });
});

describe("leerSkill", () => {
  let casa = "";
  afterEach(() => { fs.rmSync(casa, { recursive: true, force: true }); });

  it("lee las instrucciones sin el encabezado y rechaza nombres raros", () => {
    casa = fs.mkdtempSync(path.join(os.tmpdir(), "shady-skill-"));
    const dir = path.join(casa, ".claude/skills/tdd");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "SKILL.md"), "---\nname: tdd\ndescription: x\n---\n# TDD\nPrueba primero.\n");
    expect(leerSkill("tdd", casa)).toMatchObject({ nombre: "tdd", instrucciones: "# TDD\nPrueba primero." });
    expect(leerSkill("mattpocock-skills:tdd", casa)?.nombre).toBe("tdd");
    expect(leerSkill("../etc", casa)).toBeNull();
    expect(leerSkill("otra", casa)).toBeNull();
  });
});
