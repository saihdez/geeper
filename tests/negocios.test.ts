import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { empresasPosibles, familias } from "@/lib/negocios";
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

  describe("una empresa y sus productos", () => {
    const crear = (nombre: string, empresa?: string) => cambiarNegocios({ accion: "guardar", datos: { ...sol, nombre, empresa } }).activo!;
    const arbol = () => familias(leerNegocios()).map((f) => [f.negocio.nombre, f.productos.map((p) => p.nombre)]);

    it("van juntos, cada uno con sus datos, y al borrar la empresa los productos se quedan", () => {
      const dimerso = crear("Dimerso");
      crear("Farol", dimerso);
      crear("Luna");
      crear("Booka", dimerso);
      expect(arbol()).toEqual([["Dimerso", ["Farol", "Booka"]], ["Luna", []]]);
      cambiarNegocios({ accion: "borrar", id: dimerso });
      expect(arbol()).toEqual([["Farol", []], ["Luna", []], ["Booka", []]]);
    });

    it("un solo nivel: ni de sí mismo, ni de un producto, ni una empresa con productos", () => {
      const dimerso = crear("Dimerso");
      const farol = crear("Farol", dimerso);
      const luna = crear("Luna");
      expect(() => crear("Mini", farol)).toThrow(/producto/);
      expect(() => crear("Mini", "no-existe")).toThrow(/producto/);
      for (const empresa of [dimerso, luna]) expect(() => cambiarNegocios({ accion: "guardar", id: dimerso, datos: { ...sol, empresa } })).toThrow(/producto/);
      expect(empresasPosibles(leerNegocios(), dimerso)).toEqual([]);
      expect(empresasPosibles(leerNegocios(), farol).map((n) => n.nombre)).toEqual(["Dimerso", "Luna"]);
    });

    it("una versión de antes que guarda la lista no separa los productos", () => {
      const dimerso = crear("Dimerso");
      crear("Farol", dimerso);
      const archivo = path.join(dir, "negocios.json");
      const l = JSON.parse(fs.readFileSync(archivo, "utf8")) as { negocios: { empresa?: string }[] };
      for (const n of l.negocios) delete n.empresa;
      fs.writeFileSync(archivo, JSON.stringify(l));
      expect(arbol()).toEqual([["Dimerso", ["Farol"]]]);
    });
  });

  it("un archivo roto no se pisa", () => {
    fs.writeFileSync(path.join(dir, "negocios.json"), "{roto");
    guardarPerfil(luna);
    expect(fs.readdirSync(dir).some((f) => f.startsWith("negocios.json.roto-"))).toBe(true);
  });
});
