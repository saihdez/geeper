import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { guardarPerfil, leerPerfil } from "@/lib/perfil-disco";

let dir = "";
const previo = process.env.GEEPER_DATA;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-perfil-"));
  process.env.GEEPER_DATA = dir;
});
afterEach(() => {
  if (previo === undefined) delete process.env.GEEPER_DATA;
  else process.env.GEEPER_DATA = previo;
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("perfil en disco", () => {
  it("sin archivo no hay perfil", () => expect(leerPerfil()).toBeNull());
  it("guarda y lo que no se manda se queda como estaba", () => {
    guardarPerfil({ nombre: "Luna", preset: "belleza", enlace: "wa.me/506" });
    const p = guardarPerfil({ ciudad: "Heredia" });
    expect(p.nombre).toBe("Luna");
    expect(leerPerfil()?.ciudad).toBe("Heredia");
    expect(fs.existsSync(path.join(dir, "perfil.json"))).toBe(true);
  });
  it("un archivo roto se trata como «sin perfil»", () => {
    fs.writeFileSync(path.join(dir, "perfil.json"), "{no es json");
    expect(leerPerfil()).toBeNull();
  });
  it("no guarda datos inválidos", () => {
    expect(() => guardarPerfil({ nombre: "", enlace: "x" })).toThrow();
  });
});
