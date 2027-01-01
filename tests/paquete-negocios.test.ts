import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Los estilos viven en la base: aquí sólo importa la carpeta de datos.
vi.mock("@/lib/estilo-negocio", () => ({ duenoEstilo: async () => null, repartirIdentidades: async () => undefined, sincronizarEstiloNegocio: async () => undefined }));

import { cambiarMarketing, leerMarketing } from "@/lib/marketing/disco";
import { accionMemoria, leerMemoria } from "@/lib/memoria-disco";
import { familiaDe, leerPaquete, MAX_NEGOCIOS, nombreDelPaquete, planImportar, type PaqueteNegocios } from "@/lib/paquete-negocios";
import { cambiarNegocios, leerNegocios } from "@/lib/perfil-disco";
import { reglasDeCampana } from "@/servicios/anuncios/reglas";
import { exportarNegocios, importarNegocios, vistaDeImportar } from "@/servicios/negocios/paquete";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const previo = process.env.GEEPER_DATA;
const carpetas: string[] = [];
let pcA = "";
let pcB = "";
const usar = (dir: string) => void (process.env.GEEPER_DATA = dir);
const nueva = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-paquete-"));
  carpetas.push(d);
  return d;
};
const id = (nombre: string) => leerNegocios().negocios.find((n) => n.nombre === nombre)!.id;
const agregar = (nombre: string, mas: object = {}) => {
  cambiarNegocios({ accion: "guardar", datos: { nombre, preset: "servicios", enlace: "https://ejemplo.com", ...mas } });
  return id(nombre);
};
/** Como si viajara en un archivo. */
const viajar = (p: PaqueteNegocios) => leerPaquete(JSON.parse(JSON.stringify(p)));

beforeEach(async () => {
  pcA = nueva();
  pcB = nueva();
  usar(pcA);
  fs.mkdirSync(path.join(pcA, "marcas-web"));
  fs.writeFileSync(path.join(pcA, "marcas-web", "logo-a.png"), PNG);
  const empresa = agregar("Empresa", { logo: "marcas-web/logo-a.png" });
  const producto = agregar("Producto", { empresa });
  agregar("Hermano", { empresa });
  agregar("Cliente", { clienteDe: producto });
  agregar("Otra empresa");
  await accionMemoria(empresa, { accion: "voz", voz: { suena: [], usa: [], nunca: ["el mejor"] } });
  await accionMemoria(empresa, { accion: "precios", precios: { revisar: true, lugares: ["Mi página"], dias: 5 } });
  await accionMemoria(producto, { accion: "dato", tipo: "precio", texto: "Plan a $10" });
  cambiarMarketing(id("Cliente"), (m) => ({ ...m, cuentas: ["cuenta-de-a"], cliente: { ...m.cliente, contacto: "Ana 8888-0000", notas: "paga tarde", estado: "activo" } }));
});
afterEach(() => {
  if (previo === undefined) delete process.env.GEEPER_DATA;
  else process.env.GEEPER_DATA = previo;
  for (const d of carpetas.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe("qué va en el archivo", () => {
  const nombres = (n?: string) => familiaDe(leerNegocios(), n && id(n)).map((x) => x.nombre);
  it("una empresa va con sus productos y los clientes de todos", () => {
    expect(nombres("Empresa")).toEqual(["Empresa", "Producto", "Hermano", "Cliente"]);
    expect(nombres()).toHaveLength(5);
  });
  it("un producto va con su empresa y sus clientes, sin sus hermanos; un cliente, solo", () => {
    expect(nombres("Producto")).toEqual(["Empresa", "Producto", "Cliente"]);
    expect(nombres("Cliente")).toEqual(["Cliente"]);
  });
  it("nunca lleva cuentas de redes ni el contacto o las notas de un cliente", async () => {
    const { paquete } = await exportarNegocios();
    const texto = JSON.stringify(paquete);
    for (const privado of ["cuenta-de-a", "Ana 8888-0000", "paga tarde", pcA]) expect(texto).not.toContain(privado);
    expect(paquete.negocios.find((e) => e.negocio.nombre === "Cliente")!.marketing.cliente.estado).toBe("activo");
  });
  it("no exporta un perfil que no se puede leer como si estuviera vacío", async () => {
    fs.writeFileSync(path.join(pcA, "memoria", `${id("Empresa")}.json`), "{roto");
    await expect(exportarNegocios()).rejects.toThrow(/No pude leer/);
  });
});

describe("de una PC a otra", () => {
  it("llega todo: lazos, reglas heredadas, datos y logo", async () => {
    const { paquete, sinLogo } = await exportarNegocios(id("Empresa"));
    expect(sinLogo).toEqual([]);
    usar(pcB);
    const r = await importarNegocios(viajar(paquete));
    expect(r.nuevos).toEqual(["Empresa", "Producto", "Hermano", "Cliente"]);
    const l = leerNegocios();
    expect(l.activo).toBe(id("Empresa"));
    expect(l.negocios.find((n) => n.nombre === "Cliente")!.clienteDe).toBe(id("Producto"));
    expect(leerMemoria(id("Producto")).memoria.datos[0]!.texto).toBe("Plan a $10");
    const reglas = reglasDeCampana({ negocioId: id("Producto"), productoDimerso: null, marca: "" });
    expect(reglas.nunca.map((n) => n.texto)).toEqual(["el mejor"]);
    expect(reglas.precios?.dias).toBe(5);
    const logo = l.negocios.find((n) => n.nombre === "Empresa")!.logo!;
    expect(fs.readFileSync(path.join(pcB, logo))).toEqual(PNG);
  });

  it("importarlo otra vez actualiza sin repetir, y deja lo que es de esa PC y una copia de antes", async () => {
    const { paquete } = await exportarNegocios(id("Empresa"));
    usar(pcB);
    agregar("Negocio de B");
    await importarNegocios(viajar(paquete));
    expect(leerNegocios().activo).toBe(id("Negocio de B"));
    cambiarMarketing(id("Cliente"), (m) => ({ ...m, cuentas: ["cuenta-de-b"], cliente: { ...m.cliente, contacto: "Contacto en B" } }));
    await accionMemoria(id("Producto"), { accion: "dato", tipo: "otro", texto: "Sólo en B" });

    expect(vistaDeImportar(viajar(paquete))).toMatchObject({ nuevos: [], actualizados: ["Empresa", "Producto", "Hermano", "Cliente"] });
    expect(leerMemoria(id("Producto")).memoria.datos).toHaveLength(2); // la vista no toca nada
    await importarNegocios(viajar(paquete));

    expect(leerNegocios().negocios).toHaveLength(5);
    expect(leerMemoria(id("Producto")).memoria.datos.map((d) => d.texto)).toEqual(["Plan a $10"]);
    expect(leerMarketing(id("Cliente"))).toMatchObject({ cuentas: ["cuenta-de-b"], cliente: { contacto: "Contacto en B", estado: "activo" } });
    const copias = fs.readdirSync(path.join(pcB, "negocios-respaldos"));
    expect(copias).toHaveLength(1);
    const copia = leerPaquete(JSON.parse(fs.readFileSync(path.join(pcB, "negocios-respaldos", copias[0]!), "utf8")));
    expect(copia.negocios.find((e) => e.negocio.nombre === "Producto")!.memoria.datos).toHaveLength(2);
  });

  it("si ya estaba creado a mano con ese nombre, lo usa; con dos iguales, no adivina", async () => {
    const { paquete } = await exportarNegocios(id("Otra empresa"));
    usar(pcB);
    const aMano = agregar("OTRA EMPRESA");
    expect(planImportar(leerNegocios(), viajar(paquete), () => "x").ids.get(paquete.negocios[0]!.negocio.id)).toBe(aMano);
    cambiarNegocios({ accion: "guardar", datos: { nombre: "Otra Empresa", preset: "servicios", enlace: "-" } });
    expect(vistaDeImportar(viajar(paquete)).nuevos).toEqual(["Otra empresa"]);
  });

  it("si algo de esta PC no se puede leer, no cambia nada", async () => {
    const { paquete } = await exportarNegocios(id("Empresa"));
    usar(pcB);
    await importarNegocios(viajar(paquete));
    fs.writeFileSync(path.join(pcB, "memoria", `${id("Producto")}.json`), "{roto");
    const antes = fs.readFileSync(path.join(pcB, "negocios.json"), "utf8");
    await expect(importarNegocios(viajar(paquete))).rejects.toThrow(/No pude leer/);
    expect(fs.readFileSync(path.join(pcB, "negocios.json"), "utf8")).toBe(antes);
  });
});

describe("archivos que no sirven", () => {
  it("lo dice en palabras simples", async () => {
    const { paquete } = await exportarNegocios();
    expect(() => leerPaquete({ hola: 1 })).toThrow(/no es una empresa exportada/);
    expect(() => leerPaquete({ ...paquete, version: 2 })).toThrow(/más nuevo/);
    expect(() => leerPaquete({ ...paquete, negocios: [{}] })).toThrow(/dañado/);
    expect(() => leerPaquete({ ...paquete, negocios: [paquete.negocios[0], paquete.negocios[0]] })).toThrow(/dañado/);
    const malo = structuredClone(paquete);
    malo.negocios[0]!.negocio.id = "../../fuera";
    expect(() => leerPaquete(malo)).toThrow(/dañado/);
  });
  it("no pasa del tope de negocios", async () => {
    const { paquete } = await exportarNegocios();
    const base = leerNegocios().negocios[4]!;
    const llena = { activo: "n0", negocios: Array.from({ length: MAX_NEGOCIOS }, (_, i) => ({ ...base, id: `n${i}`, nombre: `N ${i}` })) };
    expect(() => planImportar(llena, paquete, () => "x")).toThrow(/Caben 50/);
  });
  it("el nombre del archivo no trae acentos ni espacios", () => {
    expect(nombreDelPaquete("Salón Lía & Co.", "2026-12-30")).toBe("salon-lia-co-2026-12-30.geeper.json");
  });
});
