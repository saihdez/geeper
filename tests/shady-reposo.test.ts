import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cambiarReposo, mantenerReposo, resumenReposo } from "@/servicios/shady/reposo";

let casa = "";
const ajustes = () => path.join(casa, ".claude/settings.json");
const leer = () => JSON.parse(fs.readFileSync(ajustes(), "utf8")) as Record<string, unknown>;
const skill = (nombre: string) => {
  const dir = path.join(casa, ".claude/skills", nombre);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "SKILL.md"), `---\nname: ${nombre}\ndescription: ${"a".repeat(800)}\n---\n`);
};

beforeEach(() => {
  casa = fs.mkdtempSync(path.join(os.tmpdir(), "shady-reposo-"));
  for (const n of ["tdd", "blender-core", "blender-hair", "blender-rendering", "trader-news"]) skill(n);
  fs.writeFileSync(ajustes(), JSON.stringify({ model: "opus", skillListingMaxDescChars: 400, skillOverrides: { "blender-hair": "off" } }));
});
afterEach(() => { fs.rmSync(casa, { recursive: true, force: true }); });

describe("skills en reposo", () => {
  it("baja el peso sin tocar la entrada, los demás ajustes ni lo que se apagó a mano", () => {
    expect(resumenReposo(casa)).toEqual({ tokens: 400, paquetes: [
      { id: "blender", cuantas: 2, tokens: 200, reposo: false }, { id: "bolsa", cuantas: 1, tokens: 100, reposo: false }] });
    cambiarReposo(["blender", "bolsa"], true, casa);
    expect(leer()).toEqual({ model: "opus", skillListingMaxDescChars: 400,
      skillOverrides: { "blender-hair": "off", "blender-rendering": "name-only", "trader-news": "name-only" } });
    expect(resumenReposo(casa)).toMatchObject({ tokens: 200, paquetes: [{ reposo: true }, { reposo: true }] });
    cambiarReposo(["blender", "bolsa"], false, casa);
    expect(leer().skillOverrides).toEqual({ "blender-hair": "off" });
  });

  it("lo nuevo de un paquete en reposo entra en reposo; un paquete despierto no se toca", () => {
    mantenerReposo(casa);
    expect(leer().skillOverrides).toEqual({ "blender-hair": "off" });
    cambiarReposo(["blender"], true, casa);
    skill("blender-nueva");
    mantenerReposo(casa);
    expect(leer().skillOverrides).toEqual({ "blender-hair": "off", "blender-rendering": "name-only", "blender-nueva": "name-only" });
  });

  it("no escribe encima de unos ajustes que no se entienden", () => {
    fs.writeFileSync(ajustes(), "{ roto");
    expect(() => cambiarReposo(["bolsa"], true, casa)).toThrow("no cambié nada");
    expect(fs.readFileSync(ajustes(), "utf8")).toBe("{ roto");
    expect(resumenReposo(casa).tokens).toBeGreaterThan(0);
  });
});
