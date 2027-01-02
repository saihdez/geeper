/** Clientes de una marca (negocios aparte) y de qué marca es cada cosa que se crea. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { alcance, clientesDe, conClientesPosibles, conLazosValidos, empresasPosibles, familias, type ListaNegocios, type Negocio } from "@/lib/negocios";
import { cambiarNegocios, leerNegocios } from "@/lib/perfil-disco";
import { PerfilNegocio } from "@/lib/perfil";
import { anotarNegocio, conNegocio, leerPertenencias } from "@/lib/pertenencia";

const n = (id: string, mas: Partial<Negocio> = {}): Negocio => ({ ...PerfilNegocio.parse({ nombre: id, preset: "belleza", enlace: "-", creado: "2026-01-02T00:00:00.000Z" }), id, ...mas });
const LISTA: ListaNegocios = { activo: "farol", negocios: [n("casa"), n("farol", { empresa: "casa" }), n("cafe", { clienteDe: "farol" }), n("bar", { clienteDe: "casa" })] };

describe("clientes de una marca", () => {
  it("van debajo de su marca, aparte de los productos", () => {
    expect(clientesDe(LISTA, "farol").map((x) => x.id)).toEqual(["cafe"]);
    expect(clientesDe(LISTA, "casa").map((x) => x.id)).toEqual(["bar"]);
    expect(familias(LISTA).map((f) => [f.negocio.id, f.productos.map((p) => p.id)])).toEqual([["casa", ["farol"]]]);
  });
  it("la empresa ve lo suyo y lo de sus productos, no lo de los clientes", () => {
    expect([...alcance(LISTA, "casa")].sort()).toEqual(["casa", "farol"]);
    expect([...alcance(LISTA, "farol")]).toEqual(["farol"]);
    expect([...alcance(LISTA, "cafe")]).toEqual(["cafe"]);
  });
  it("un cliente no puede tener clientes ni productos", () => {
    expect(conClientesPosibles(LISTA).map((x) => x.id)).toEqual(["casa", "farol"]);
    expect(empresasPosibles(LISTA).map((x) => x.id)).not.toContain("cafe");
  });
  it("si su marca ya no existe, queda suelto y no se pierde", () => {
    const l = conLazosValidos({ activo: "cafe", negocios: [n("cafe", { clienteDe: "borrada" })] });
    expect(l.negocios[0]!.clienteDe).toBeUndefined();
    expect(familias(l).map((f) => f.negocio.id)).toEqual(["cafe"]);
  });
});

describe("en disco", () => {
  const antes = process.env.GEEPER_DATA;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-clientes-"));
  beforeAll(() => { process.env.GEEPER_DATA = dir; });
  afterAll(() => {
    if (antes === undefined) delete process.env.GEEPER_DATA; else process.env.GEEPER_DATA = antes;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  it("lo último que se anotó manda, y lo que no está anotado se deduce", () => {
    anotarNegocio("webs:a", "farol");
    anotarNegocio("webs:a", "cafe");
    anotarNegocio("webs:b", "farol");
    anotarNegocio("webs:b", null);
    expect(leerPertenencias().get("webs:a")).toBe("cafe");
    const con = conNegocio([{ id: "a" }, { id: "b" }, { id: "c" }], (x) => `webs:${x.id}`, () => "casa");
    expect(con.map((x) => x.negocioId)).toEqual(["cafe", null, "casa"]);
  });
  it("el cliente guarda de quién es, y se suelta si esa marca se borra", () => {
    const datos = (nombre: string, mas = {}) => ({ nombre, preset: "belleza", enlace: "-", ...mas });
    const farol = cambiarNegocios({ accion: "guardar", datos: datos("Farol") }).negocios[0]!.id;
    cambiarNegocios({ accion: "guardar", datos: datos("Café", { clienteDe: farol }) });
    const cafe = () => leerNegocios().negocios.find((x) => x.nombre === "Café")!;
    expect(cafe().clienteDe).toBe(farol);
    // Con clientes debajo no puede pasar a ser cliente de su cliente.
    expect(() => cambiarNegocios({ accion: "guardar", id: farol, datos: datos("Farol", { clienteDe: cafe().id }) })).toThrow();
    cambiarNegocios({ accion: "borrar", id: farol });
    expect(cafe().clienteDe).toBeUndefined();
  });
});
