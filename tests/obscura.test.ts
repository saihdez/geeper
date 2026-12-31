/** Obscura: archivo fijado por equipo y cuándo se pasa a Chrome. */
import { describe, expect, it } from "vitest";
import { LEER_PAGINA, lecturaPobre, type LecturaWeb } from "@/lib/marca-web";
import { abrirObscura, archivoObscura, obscuraListo, versionObscura } from "@/lib/obscura";

describe("archivoObscura", () => {
  it("cada equipo tiene su archivo con la suma fijada, y nunca la edición stealth", () => {
    const todos = [archivoObscura("mac", "arm64"), archivoObscura("mac", "x64"), archivoObscura("windows", "x64"), archivoObscura("linux", "x64")];
    for (const a of todos) {
      expect(a!.sha256).toMatch(/^[a-f0-9]{64}$/);
      expect(a!.archivo).not.toMatch(/stealth|no-render/);
    }
    expect(new Set(todos.map((a) => a!.sha256)).size).toBe(4);
    expect(archivoObscura("linux", "arm64")).toBeNull();
  });
});

it("lo que se corre en la página junta los espacios sin borrar las «s»", () => {
  expect(LEER_PAGINA).toContain("replace(/\\s+/g");
});

describe("cuándo se prueba con Chrome", () => {
  const l = { h1: "", botones: [] as string[] } as LecturaWeb;
  it("si la página salió casi vacía", () => {
    expect(lecturaPobre(l, null)).toBe(true);
    expect(lecturaPobre({ ...l, h1: "Hola" }, null)).toBe(false);
    expect(lecturaPobre({ ...l, botones: ["Comprar"] }, null)).toBe(false);
    expect(lecturaPobre(l, { nombre: "logo.svg" })).toBe(false);
  });
});

describe.skipIf(!process.env.GEEPER_PRUEBAS_REALES)("Obscura de verdad", () => {
  it("arranca, lee una página y no deja abrir una dirección de este equipo", async () => {
    expect(await obscuraListo({ esperar: false }), "instálalo primero").toBe(true);
    expect(await versionObscura()).toMatch(/^obscura /);
    const { nav, cerrar } = await abrirObscura();
    try {
      const page = await nav.newPage();
      await page.setContent("<h1>Hola</h1>");
      expect(await page.evaluate("document.querySelector('h1').textContent")).toBe("Hola");
      await expect(page.goto("http://127.0.0.1:9/", { timeout: 10_000 })).rejects.toThrow();
    } finally {
      cerrar();
    }
  }, 30_000);
});
