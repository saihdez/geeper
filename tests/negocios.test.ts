import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cambiarNegocios, guardarPerfil, leerNegocios, leerPerfil } from "@/lib/perfil-disco";

let dir = "";
const previo = process.env.GEEPER_DATA;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-negocios-"));
  process.env.GEEPER_DATA = dir;
});
afterEach(() => {
  if (previo === undefined) delete process.env.GEEPER_DATA;
  else process.env.GEEPER_DATA = previo;
  fs.rmSync(dir, { recursive: true, force: true });
});

const luna = { nombre: "Luna", preset: "belleza", enlace: "wa.me/506" };
const sol = { nombre: "Sol", preset: "tienda", enlace: "sol.com" };

describe("mis negocios", () => {
  it("el perfil de antes pasa a ser el primero", () => {
    fs.writeFileSync(path.join(dir, "perfil.json"), JSON.stringify(luna));
    expect(leerNegocios()).toMatchObject({ activo: "principal", negocios: [{ nombre: "Luna" }] });
    cambiarNegocios({ accion: "guardar", datos: sol });
    expect(leerNegocios().negocios.map((n) => n.nombre)).toEqual(["Luna", "Sol"]);
  });

  it("el perfil es el del negocio en uso, también para las versiones de antes", () => {
    guardarPerfil(luna);
    cambiarNegocios({ accion: "guardar", datos: sol });
    expect(leerPerfil()?.nombre).toBe("Sol");
    cambiarNegocios({ accion: "activar", id: leerNegocios().negocios[0]!.id });
    expect(leerPerfil()?.nombre).toBe("Luna");
    expect(JSON.parse(fs.readFileSync(path.join(dir, "perfil.json"), "utf8")).nombre).toBe("Luna");
  });

  it("editar reemplaza y borrar el que está en uso pasa a otro", () => {
    guardarPerfil({ ...luna, ciudad: "Heredia" });
    cambiarNegocios({ accion: "guardar", datos: sol });
    const [a, b] = leerNegocios().negocios;
    cambiarNegocios({ accion: "guardar", id: a!.id, datos: luna });
    expect(leerNegocios().negocios[0]!.ciudad).toBeUndefined();
    cambiarNegocios({ accion: "borrar", id: b!.id });
    expect(leerPerfil()?.nombre).toBe("Luna");
    cambiarNegocios({ accion: "borrar", id: a!.id });
    expect(leerPerfil()).toBeNull();
  });

  it("un archivo roto no se pisa", () => {
    fs.writeFileSync(path.join(dir, "negocios.json"), "{roto");
    guardarPerfil(luna);
    expect(fs.readdirSync(dir).some((f) => f.startsWith("negocios.json.roto-"))).toBe(true);
  });
});
