import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { deshacerLimpieza, leerQuitadas, limpiarSkills, ultimaLimpieza } from "@/servicios/shady/limpiar";

let casa = "";
const skill = (rel: string, nombre: string) => {
  const dir = path.join(casa, rel);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "SKILL.md"), `---\nname: ${nombre}\ndescription: algo\n---\n`);
  return dir;
};

beforeEach(() => { casa = fs.mkdtempSync(path.join(os.tmpdir(), "shady-limpiar-")); });
afterEach(() => { fs.rmSync(casa, { recursive: true, force: true }); });

describe("limpiar skills que sobran", () => {
  it("mueve a un respaldo, anota en la lista y deshace", () => {
    const copia = skill(".claude/skills/tdd-workflow", "tdd-workflow");
    const origen = skill("externos/matt/claude-handoff", "claude-handoff");
    fs.mkdirSync(path.join(casa, ".agents/skills"), { recursive: true });
    const enlace = path.join(casa, ".agents/skills/claude-handoff");
    fs.symlinkSync(origen, enlace);
    const queda = skill(".claude/skills/tdd", "tdd");

    const r = limpiarSkills(["tdd-workflow", "claude-handoff", "no-instalada", "../malo"], casa);
    expect(r.quitadas.sort()).toEqual(["claude-handoff", "tdd-workflow"]);
    expect(r.noEstaban).toEqual(["no-instalada"]);
    expect(fs.existsSync(copia)).toBe(false);
    expect(fs.existsSync(enlace)).toBe(false);
    expect(fs.existsSync(origen)).toBe(true); // el clon del autor no se toca
    expect(fs.existsSync(queda)).toBe(true);
    expect(leerQuitadas(casa)).toEqual(["claude-handoff", "no-instalada", "tdd-workflow"]);
    expect(ultimaLimpieza(casa)?.manifiesto.nombres.sort()).toEqual(["claude-handoff", "tdd-workflow"]);

    expect(deshacerLimpieza(casa).devueltas.sort()).toEqual(["claude-handoff", "tdd-workflow"]);
    expect(fs.existsSync(path.join(copia, "SKILL.md"))).toBe(true);
    expect(fs.readlinkSync(enlace)).toBe(origen);
    expect(leerQuitadas(casa)).toEqual(["no-instalada"]);
    expect(ultimaLimpieza(casa)).toBeNull();
  });

  it("sin nada que quitar no crea respaldo", () => {
    expect(limpiarSkills([], casa)).toEqual({ quitadas: [], noEstaban: [] });
    expect(ultimaLimpieza(casa)).toBeNull();
    expect(deshacerLimpieza(casa)).toEqual({ devueltas: [] });
  });
});
