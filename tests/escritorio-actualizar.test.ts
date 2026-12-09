/** Actualizar la app de escritorio sin reinstalar (escritorio/actualizar.ts, docs/ESCRITORIO.md). */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { canalDe, cuadroListo, cuadroSinNovedad, hayTareasEnMarcha } from "../escritorio/actualizar";
import { plantillaMenu } from "../escritorio/reglas";

const flujo = fs.readFileSync(path.join(__dirname, "..", ".github", "workflows", "escritorio.yml"), "utf8");
const pkg = (actualizaciones: unknown) => ({ name: "geeper", geeper: { actualizaciones } });

describe("canal de actualizaciones", () => {
  it("sólo releases de GitHub por https, y sólo en Windows", () => {
    const integ = "https://github.com/saihdez/geeper/releases/download/integracion";
    const ultima = "https://github.com/saihdez/geeper/releases/latest/download";
    expect(canalDe(pkg(integ), "win32")).toBe(integ);
    expect(canalDe(pkg(ultima), "win32")).toBe(ultima);
    expect(canalDe(pkg(integ), "darwin")).toBeNull();
    expect(canalDe(pkg(integ), "linux")).toBeNull(); // el .deb no se actualiza solo
    expect(canalDe(pkg(integ), "linux", true)).toBe(integ); // el AppImage sí
    for (const malo of ["http://github.com/a/b/releases/download/x", "https://evil.com/a/b/releases/download/x", "https://github.com/a/b/releases/download/x/../../y", "https://github.com.evil.com/a/b/releases/latest/download", 42, null]) {
      expect(canalDe(pkg(malo), "win32")).toBeNull();
    }
  });
  it("un build local (sin canal) no se actualiza solo", () => {
    expect(canalDe({ name: "geeper", version: "0.1.0" }, "win32")).toBeNull();
    expect(canalDe(null, "win32")).toBeNull();
  });
});

describe("cuándo reiniciar", () => {
  it("con tareas en cola o en curso recomienda esperar a cerrar; ante la duda, también", () => {
    expect(hayTareasEnMarcha({ trabajos: [{ estado: "hecho" }, { estado: "fallido" }, { estado: "pausado" }] })).toBe(false);
    expect(hayTareasEnMarcha({ trabajos: [{ estado: "corriendo" }] })).toBe(true);
    expect(hayTareasEnMarcha({ trabajos: [{ estado: "pendiente" }] })).toBe(true);
    expect(hayTareasEnMarcha(null)).toBe(true);
    expect(cuadroListo("0.1.80", true).defaultId).toBe(1);
    expect(cuadroListo("0.1.80", false).defaultId).toBe(0);
    expect(cuadroListo("0.1.80", true).detail).toMatch(/tareas en marcha/);
  });
  it("los textos son simples y dicen que los proyectos no se tocan", () => {
    const c = cuadroListo("0.1.80", false);
    expect(c.buttons).toEqual(["Reiniciar y actualizar", "Al cerrar Geeper"]);
    expect(c.message).toContain("0.1.80");
    expect(c.detail).toMatch(/proyectos no se tocan/);
    expect(cuadroSinNovedad("al-dia", "0.1.80").detail).toContain("0.1.80");
    for (const t of [c.detail, cuadroSinNovedad("sin-canal", "x").detail, cuadroSinNovedad("fallo", "x").detail]) {
      expect(t).not.toMatch(/https?:|\.yml|electron|release/i);
    }
  });
});

describe("menú y CI", () => {
  it("«Buscar actualizaciones» sólo aparece donde la app se actualiza sola", () => {
    const nada = () => {};
    const textos = (m: ReturnType<typeof plantillaMenu>) => JSON.stringify(m.map((i) => i.submenu));
    expect(textos(plantillaMenu(false, { abrirProyectos: nada, abrirRegistros: nada, herramientasDesarrollo: nada, buscarActualizaciones: nada }))).toContain("Buscar actualizaciones");
    expect(textos(plantillaMenu(true, { abrirProyectos: nada, abrirRegistros: nada, herramientasDesarrollo: nada }))).not.toContain("Buscar actualizaciones");
  });
  it("cada build de integración sube de versión y lleva el canal de su release", () => {
    expect(flujo).toMatch(/GEEPER_VERSION=0\.1\.\$GITHUB_RUN_NUMBER/);
    expect(flujo).toMatch(/canal="https:\/\/github\.com\/\$GITHUB_REPOSITORY\/releases\/download\/integracion"/);
    expect(flujo).toMatch(/RUNNER_OS" != macOS[^\n]*GEEPER_ACTUALIZACIONES=\$canal/);
  });
  it("la release lleva lo que la app necesita para actualizarse (latest.yml y .blockmap) y borra los instaladores viejos", () => {
    const integ = flujo.slice(flujo.indexOf("  integracion:"), flujo.indexOf("  release:"));
    expect(integ).toMatch(/dist-escritorio\/\*\.blockmap/);
    expect(integ).toMatch(/dist-escritorio\/latest\*\.yml/);
    expect(integ).toMatch(/gh release delete-asset integracion/);
    const rel = flujo.slice(flujo.indexOf("  release:"));
    expect(rel).toMatch(/dist-escritorio\/latest\*\.yml/);
    expect(rel).toMatch(/dist-escritorio\/\*\.blockmap/);
  });
});
