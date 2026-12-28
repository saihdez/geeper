import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { chequearSkills } from "@/servicios/skills-al-dia";

let casa = "";
beforeEach(() => { casa = fs.mkdtempSync(path.join(os.tmpdir(), "skills-")); });
afterEach(() => fs.rmSync(casa, { recursive: true, force: true }));

const registro = (n: string, texto: string) => {
  fs.mkdirSync(path.join(casa, ".cache", `skills-${n}`), { recursive: true });
  fs.writeFileSync(path.join(casa, ".cache", `skills-${n}`, "registro.log"), texto);
};

it("no dice nada en un equipo sin sincronizadores", () => {
  expect(chequearSkills(casa)).toBeNull();
});

it("sólo cuenta la última vuelta: un error ya resuelto no avisa", () => {
  registro("nano", "== 2026-12-26 16:00:00 ==\nerror: falló\n== 2026-12-27 16:00:00 ==\nlisto: 2 skills\n");
  expect(chequearSkills(casa)).toMatchObject({ ok: true, detalle: "al día" });
  registro("nano", "== 2026-12-26 16:00:00 ==\nlisto\n== 2026-12-27 16:00:00 ==\nerror: el clon no trae las skills\n");
  expect(chequearSkills(casa)).toMatchObject({ ok: false, aviso: true, detalle: "Necesitan revisión: nano", reparo: "skills" });
});

it("avisa de una skill cuyo enlace ya no lleva a nada", () => {
  registro("matt", "== 2026-12-27 16:00:00 ==\nlisto\n");
  const skills = path.join(casa, ".claude", "skills");
  fs.mkdirSync(path.join(skills, "sana"), { recursive: true });
  fs.symlinkSync(path.join(casa, "no-existe"), path.join(skills, "rota"), "junction");
  expect(chequearSkills(casa)?.detalle).toBe("Necesitan revisión: rota");
});

it("avisa de una skill cuyo encabezado no se puede leer", () => {
  registro("matt", "== 2026-12-27 16:00:00 ==\nlisto\n");
  const poner = (n: string, encabezado: string) => {
    fs.mkdirSync(path.join(casa, ".claude", "skills", n), { recursive: true });
    fs.writeFileSync(path.join(casa, ".claude", "skills", n, "SKILL.md"), `---\n${encabezado}\n---\n# Hola\n`);
  };
  poner("sana", "name: sana\ndescription: Úsala para revisar https://ejemplo.com");
  poner("citada", 'name: citada\ndescription: "Úsala así: con comillas"');
  poner("plegada", "name: plegada\ndescription: >-\n  Úsala así: en varias líneas");
  poner("suelta", "name: suelta\ndescription: Úsala así: sin comillas");
  poner("muda", "name: muda");
  expect(chequearSkills(casa)?.detalle).toBe("Necesitan revisión: muda, suelta");
});
