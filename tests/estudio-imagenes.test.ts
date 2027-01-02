import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTranslator } from "next-intl";
import { describirAngulo, giroDesdePunto } from "@/components/angulos";
import es from "@/i18n/mensajes-es";
import { momentosCada } from "@/components/fotos-de-video";
import { lugarLibre, promptConNotas } from "@/components/tablero-ideas";
import { guardarMedio } from "@/servicios/artcraft-motor/medios";
import { PedidoEstudio, planDeEstudio } from "@/servicios/estudio-imagenes";
import { borrarTablero, crearTablero, guardarTablero, leerTablero, listarTableros, MAX_PIEZAS } from "@/servicios/tableros";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const CLAVE = "3f1c2b8a-4d5e-4f60-8a7b-9c0d1e2f3a4b";

describe("ayudas de las pantallas", () => {
  it("describe el ángulo en palabras", () => {
    const t = createTranslator({ locale: "es", messages: es, namespace: "media.angulos.descripcion" });
    const describir = (g: number, a: number, c: number) => describirAngulo(g, a, c, t);
    expect(describir(0, 0, 0)).toMatch(/^Mueve la cámara/);
    expect(describir(45, 0, 0)).toBe("La cámara gira 45° hacia la derecha.");
    expect(describir(-90, -15, 10)).toBe("La cámara gira 90° hacia la izquierda, desde abajo, en primer plano.");
    expect(describir(180, 60, 5)).toBe("Vista desde atrás, desde bien arriba, más cerca.");
  });

  it("el dial redondea a pasos de 15° y atrás es 180", () => {
    expect(giroDesdePunto(0, 1)).toBe(0);
    expect(giroDesdePunto(1, 0)).toBe(90);
    expect(giroDesdePunto(-1, 0)).toBe(-90);
    expect(giroDesdePunto(0, -1)).toBe(180);
    expect(giroDesdePunto(-0.0001, -1)).toBe(180);
    expect(giroDesdePunto(1, 1.2) % 15).toBe(0);
  });

  it("acomoda las piezas nuevas en filas de seis", () => {
    expect(lugarLibre(0)).toEqual({ x: 40, y: 40 });
    expect(lugarLibre(5)).toEqual({ x: 1640, y: 40 });
    expect(lugarLibre(6)).toEqual({ x: 40, y: 360 });
  });

  it("suma las notas del tablero a lo que se pide", () => {
    expect(promptConNotas("  un cartel  ", [])).toBe("un cartel");
    expect(promptConNotas("un cartel", [" tonos cálidos ", "", "estilo retro"])).toBe("un cartel\nIdeas: tonos cálidos; estilo retro");
  });

  it("elige los momentos de las fotos de un video", () => {
    expect(momentosCada(10, 3)).toEqual([0, 3, 6, 9]);
    expect(momentosCada(0, 2)).toEqual([]);
    expect(momentosCada(10, 0)).toEqual([]);
    expect(momentosCada(Number.NaN, 1)).toEqual([]);
    expect(momentosCada(1000, 1, 60)).toHaveLength(60);
    expect(momentosCada(1, 0.3)).toEqual([0, 0.3, 0.6, 0.9]);
  });
});

describe("pedidos de Ángulos y del tablero", () => {
  let dir = "";
  let imagen = "";
  const antes = process.env.GEEPER_DATA;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "geeper-estudio-"));
    process.env.GEEPER_DATA = dir;
    imagen = (await guardarMedio({ bytes: PNG }, { origen: "subido", nombre: "prueba" })).token;
  });
  afterAll(async () => {
    if (antes === undefined) delete process.env.GEEPER_DATA;
    else process.env.GEEPER_DATA = antes;
    await rm(dir, { recursive: true, force: true });
  });

  it("valida el pedido", () => {
    expect(PedidoEstudio.safeParse({ herramienta: "angulos", imagen, giro: 200, altura: 0, cerca: 0, clave: CLAVE }).success).toBe(false);
    expect(PedidoEstudio.safeParse({ herramienta: "angulos", imagen, giro: 30, altura: 0, cerca: 3, clave: CLAVE }).success).toBe(false);
    expect(PedidoEstudio.safeParse({ herramienta: "tablero", referencias: [imagen, imagen, imagen, imagen], prompt: "x", clave: CLAVE }).success).toBe(false);
    expect(PedidoEstudio.safeParse({ herramienta: "tablero", referencias: [], prompt: "  ", clave: CLAVE }).success).toBe(false);
    expect(PedidoEstudio.safeParse({ herramienta: "fondo", imagen: "../../etc", clave: CLAVE }).success).toBe(false);
  });

  it("Ángulos usa una sola imagen y pide el giro", async () => {
    const p = PedidoEstudio.parse({ herramienta: "angulos", imagen, giro: 45, altura: 30, cerca: 5, clave: CLAVE });
    if (p.herramienta !== "angulos") throw new Error("no");
    const plan = await planDeEstudio(p, true);
    expect(plan.clase).toBe("image");
    if (plan.clase !== "image") return;
    expect(plan.referencias).toEqual([imagen]);
    expect(plan.cantidad).toBe(1);
    expect(plan.prompt).toMatch(/[a-z]/i);
  });

  it("no crea si la cámara no se movió, ni sin Wan2GP", async () => {
    const quieto = PedidoEstudio.parse({ herramienta: "angulos", imagen, giro: 0, altura: 0, cerca: 0, clave: CLAVE });
    if (quieto.herramienta !== "angulos") throw new Error("no");
    await expect(planDeEstudio(quieto, true)).rejects.toThrow(/Mueve la cámara/);
    const bien = { ...quieto, giro: 30 };
    await expect(planDeEstudio(bien, false)).rejects.toThrow(/Wan2GP/);
  });

  it("el tablero crea con o sin imágenes y rechaza las que ya no están", async () => {
    const con = PedidoEstudio.parse({ herramienta: "tablero", referencias: [imagen], prompt: "un póster", formato: "vertical", cantidad: 2, clave: CLAVE });
    if (con.herramienta !== "tablero") throw new Error("no");
    const plan = await planDeEstudio(con, true);
    if (plan.clase !== "image") throw new Error("no");
    expect(plan.referencias).toEqual([imagen]);
    expect(plan.cantidad).toBe(2);
    const sin = await planDeEstudio({ ...con, referencias: [] }, true);
    expect(sin.clase).toBe("image");
    await expect(planDeEstudio({ ...con, referencias: ["m_" + "0".repeat(32)] }, true)).rejects.toThrow(/ya no está/);
  });
});

describe("tableros guardados", () => {
  let dir = "";
  const antes = process.env.GEEPER_DATA;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "geeper-tableros-"));
    process.env.GEEPER_DATA = dir;
  });
  afterAll(async () => {
    if (antes === undefined) delete process.env.GEEPER_DATA;
    else process.env.GEEPER_DATA = antes;
    await rm(dir, { recursive: true, force: true });
  });

  it("crea, guarda, lista y borra", async () => {
    const t = await crearTablero("Ideas de marca");
    expect((await listarTableros()).map((x) => x.id)).toContain(t.id);
    const piezas = [
      { tipo: "nota", id: "p_nota1", texto: "colores cálidos", x: 10, y: 10, ancho: 240 },
      { tipo: "imagen", id: "p_img1", token: "m_" + "a".repeat(32), x: 300, y: 10, ancho: 300 },
    ];
    const g = await guardarTablero(t.id, { nombre: "Marca", piezas });
    expect(g.nombre).toBe("Marca");
    expect((await leerTablero(t.id))?.piezas).toHaveLength(2);
    expect(await borrarTablero(t.id)).toBe(true);
    expect(await leerTablero(t.id)).toBeNull();
  });

  it("rechaza piezas repetidas, de más o fuera del lienzo", async () => {
    const t = await crearTablero("x");
    const nota = { tipo: "nota", id: "p_dup1", texto: "a", x: 0, y: 0, ancho: 200 };
    await expect(guardarTablero(t.id, { nombre: "x", piezas: [nota, nota] })).rejects.toThrow();
    await expect(guardarTablero(t.id, { nombre: "x", piezas: [{ ...nota, x: 99999 }] })).rejects.toThrow();
    const muchas = Array.from({ length: MAX_PIEZAS + 1 }, (_, i) => ({ ...nota, id: `p_n${i}aa` }));
    await expect(guardarTablero(t.id, { nombre: "x", piezas: muchas })).rejects.toThrow();
    expect(await leerTablero("../../etc/passwd")).toBeNull();
  });

  it("un archivo roto se aparta y se empieza de nuevo", async () => {
    await writeFile(path.join(dir, "_artcraft", "tableros.json"), "{roto");
    expect(await listarTableros()).toEqual([]);
    const nuevo = await crearTablero("después");
    expect(nuevo.id).toMatch(/^tab_/);
    expect((await readdir(path.join(dir, "_artcraft"))).some((f) => f.includes(".roto-"))).toBe(true);
  });

  it("guardados a la vez no se pisan", async () => {
    const hechos = await Promise.all(Array.from({ length: 8 }, (_, i) => crearTablero(`t${i}`)));
    const ids = new Set((await listarTableros()).map((t) => t.id));
    for (const h of hechos) expect(ids.has(h.id)).toBe(true);
  });
});
