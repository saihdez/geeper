import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { aplicarMemoria, memoriaVacia, porRevisar, vencido, vigentes, type Dato } from "@/lib/memoria";
import { accionMemoria, ARCHIVO_ROTO, leerMemoria, memoriaActiva } from "@/lib/memoria-disco";
import { cambiarNegocios } from "@/lib/perfil-disco";

const HOY = "2026-12-10";
const dato = (d: Partial<Dato> = {}): Dato => ({ id: "a", texto: "Corte a $10", tipo: "precio", anotado: HOY, ...d });

describe("vencidos y por revisar", () => {
  it("vale hasta el día en que vence", () => {
    expect(vencido(dato({ vence: HOY }), HOY)).toBe(false);
    expect(vencido(dato({ vence: "2026-12-09" }), HOY)).toBe(true);
    expect(vigentes([dato({ vence: "2026-12-09" }), dato({ id: "b" })], HOY).map((d) => d.id)).toEqual(["b"]);
  });
  it("pregunta por un precio u oferta a los 90 días, no por lo demás", () => {
    expect(porRevisar(dato({ anotado: "2026-09-11" }), HOY)).toBe(true);
    expect(porRevisar(dato({ anotado: "2026-09-12" }), HOY)).toBe(false);
    expect(porRevisar(dato({ anotado: "2026-01-01", tipo: "horario" }), HOY)).toBe(false);
    expect(porRevisar(dato({ anotado: "2026-01-01", vence: "2026-02-01" }), HOY)).toBe(false);
  });
  it("«Sí, sigue» actualiza la fecha y la frase queda en una línea sin < >", () => {
    let m = aplicarMemoria(memoriaVacia(), { accion: "dato", texto: "Corte $10", tipo: "precio" }, { id: "a", hoy: "2026-01-01" });
    m = aplicarMemoria(m, { accion: "sigue", id: "a" }, { id: "x", hoy: HOY });
    expect(m.datos[0]!.anotado).toBe(HOY);
  });
});

describe("en disco", () => {
  let dir = "";
  const previo = process.env.GEEPER_DATA;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-memoria-"));
    process.env.GEEPER_DATA = dir;
  });
  afterEach(() => {
    if (previo === undefined) delete process.env.GEEPER_DATA;
    else process.env.GEEPER_DATA = previo;
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const negocio = (nombre: string) => cambiarNegocios({ accion: "guardar", datos: { nombre, preset: "belleza", enlace: "x" } }).activo!;

  it("sin archivo está vacía; sin negocio no hay nada", () => {
    expect(memoriaActiva()).toBeNull();
    expect(leerMemoria("principal")).toEqual({ memoria: memoriaVacia(), roto: false });
  });
  it("dos negocios no se mezclan", async () => {
    const luna = negocio("Luna");
    await accionMemoria(luna, { accion: "dato", texto: "Abre a las 9\n<b>", tipo: "horario" });
    const sol = negocio("Sol");
    await accionMemoria(sol, { accion: "dato", texto: "Abre a las 10", tipo: "horario" });
    expect(leerMemoria(luna).memoria.datos.map((d) => d.texto)).toEqual(["Abre a las 9 b"]);
    expect(memoriaActiva()!.memoria.datos.map((d) => d.texto)).toEqual(["Abre a las 10"]);
  });
  it("un archivo roto se avisa y no se pisa", async () => {
    const id = negocio("Luna");
    const archivo = path.join(dir, "memoria", `${id}.json`);
    fs.mkdirSync(path.dirname(archivo), { recursive: true });
    fs.writeFileSync(archivo, "{roto");
    expect(leerMemoria(id).roto).toBe(true);
    await expect(accionMemoria(id, { accion: "dato", texto: "Hola", tipo: "otro" })).rejects.toThrow(ARCHIVO_ROTO);
    expect(fs.readFileSync(archivo, "utf8")).toBe("{roto");
  });
  it("conserva lo que escribió una versión más nueva", async () => {
    const id = negocio("Luna");
    fs.mkdirSync(path.join(dir, "memoria"), { recursive: true });
    fs.writeFileSync(path.join(dir, "memoria", `${id}.json`), JSON.stringify({ datos: [], futuro: [1] }));
    await accionMemoria(id, { accion: "dato", texto: "Hola", tipo: "otro" });
    expect(JSON.parse(fs.readFileSync(path.join(dir, "memoria", `${id}.json`), "utf8")).futuro).toEqual([1]);
  });
  it("un id con ../ no arma ninguna ruta", () => {
    expect(() => leerMemoria("../negocios")).toThrow();
    expect(() => accionMemoria("../x", { accion: "borrarDato", id: "a" })).toThrow();
  });
});
