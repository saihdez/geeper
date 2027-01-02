import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { creditoPh, faltaEnPedido, Pedido3d, pedidoParaBlender, recursosPhDe } from "@/servicios/escenas3d";
import { archivoFoto, archivosModelo, archivosTextura, bajarVerificado, catalogoPh, elegirHdri, fotosDe, lugaresDelGrupo, recursosDe, USER_AGENT } from "@/lib/polyhaven";
import { ADORNOS_3D, ID_POLYHAVEN, SUPERFICIES_3D } from "@/lib/polyhaven-catalogo";

const assets = {
  studio_small_09: { name: "Studio Small 09", categories: ["studio", "indoor", "urban"], authors: { "Sergej Majboroda": "All" }, download_count: 900 },
  plaza_noche: { name: "Plaza de noche", categories: ["urban", "outdoor", "night"], authors: { Ana: "photography", Beto: "processing" }, download_count: 50, backplates: true },
  muy_bajado: { name: "Estudio grande", categories: ["studio"], authors: {}, download_count: 5000 },
  "../malo": { name: "Ruta rara", categories: ["studio"], authors: {}, download_count: 1 },
  roto: { categories: ["studio"] },
};

describe("recursosDe y lugaresDelGrupo", () => {
  it("ordena por descargas, descarta ids raros y datos rotos", () => {
    const r = recursosDe(assets);
    expect(r.map((x) => x.id)).toEqual(["muy_bajado", "studio_small_09", "plaza_noche"]);
    expect(r[2]).toMatchObject({ nombre: "Plaza de noche", autores: ["Ana", "Beto"], conFotos: true });
    expect(r[0]!.miniatura).toMatch(/^https:\/\/cdn\.polyhaven\.com\/asset_img\/thumbs\/muy_bajado\.png/);
    expect(recursosDe(null)).toEqual([]);
  });
  it("filtra por grupo y no manda las listas internas a la página", () => {
    const r = recursosDe(assets);
    expect(lugaresDelGrupo(r, "estudio").map((x) => x.id)).toEqual(["muy_bajado", "studio_small_09"]);
    // Poly Haven marca sus estudios también como «urban»: en «Ciudad» van sólo los de afuera.
    expect(lugaresDelGrupo(r, "ciudad").map((x) => x.id)).toEqual(["plaza_noche"]);
    expect(lugaresDelGrupo(r, "interior")).toEqual([]);
    // Para elegir una foto, sólo los lugares que traen fotos.
    expect(lugaresDelGrupo(r, "estudio", undefined, true)).toEqual([]);
    expect(lugaresDelGrupo(r, "ciudad", undefined, true).map((x) => x.id)).toEqual(["plaza_noche"]);
    expect(lugaresDelGrupo(r, "noche", 1)).toEqual([{ id: "plaza_noche", nombre: "Plaza de noche", autores: ["Ana", "Beto"], conFotos: true, miniatura: r[2]!.miniatura }]);
  });
});

describe("elegirHdri", () => {
  const f = (res: string) => ({ url: `https://dl.polyhaven.org/file/x_${res}.hdr`, md5: "a".repeat(32), size: 10 });
  const files = { hdri: { "1k": { hdr: f("1k"), exr: f("1k") }, "2k": { hdr: f("2k") }, "8k": { hdr: f("8k") }, "16k": { exr: f("16k") } } };
  it("da la resolución pedida o la más cercana por debajo", () => {
    expect(elegirHdri(files, "2k")?.url).toMatch(/_2k\.hdr$/);
    expect(elegirHdri(files, "4k")?.url).toMatch(/_2k\.hdr$/);
    expect(elegirHdri(files, "8k")?.url).toMatch(/_8k\.hdr$/);
  });
  it("sin nada útil devuelve null", () => {
    expect(elegirHdri({}, "4k")).toBeNull();
    expect(elegirHdri({ hdri: { "4k": { hdr: { url: "no", md5: "x" } } } }, "4k")).toBeNull();
  });
});

describe("red (fetch simulado)", () => {
  let dir: string;
  const fetchReal = globalThis.fetch;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "ph-"));
    vi.stubEnv("GEEPER_DATA", dir);
  });
  afterEach(async () => {
    globalThis.fetch = fetchReal;
    vi.unstubAllEnvs();
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("el catálogo se guarda, se reusa una semana y sin internet sirve el viejo", async () => {
    const llamadas: { url: string; ua: string | null }[] = [];
    globalThis.fetch = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      llamadas.push({ url: String(url), ua: new Headers(init?.headers).get("user-agent") });
      return Response.json(assets);
    }) as typeof fetch;
    const t0 = Date.UTC(2026, 0, 1);
    expect((await catalogoPh("hdris", { ahora: t0 })).length).toBe(3);
    expect(llamadas).toEqual([{ url: "https://api.polyhaven.com/assets?type=hdris", ua: USER_AGENT }]);
    await catalogoPh("hdris", { ahora: t0 + 24 * 3600_000 });
    expect(llamadas.length).toBe(1);
    globalThis.fetch = vi.fn(async () => { throw new Error("sin red"); }) as typeof fetch;
    expect((await catalogoPh("hdris", { ahora: t0 + 30 * 24 * 3600_000 })).length).toBe(3);
    await expect(catalogoPh("textures", { ahora: t0 })).rejects.toThrow(/internet/);
  });

  it("baja verificando el md5 y sólo desde Poly Haven", async () => {
    const datos = Buffer.from("hola hdri");
    const md5 = (await import("node:crypto")).createHash("md5").update(datos).digest("hex");
    globalThis.fetch = vi.fn(async () => new Response(datos)) as typeof fetch;
    const destino = path.join(dir, "a", "x.hdr");
    await bajarVerificado({ url: "https://dl.polyhaven.org/file/x.hdr", md5, size: datos.length }, destino);
    expect(await fs.readFile(destino, "utf8")).toBe("hola hdri");
    const otro = path.join(dir, "a", "y.hdr");
    await expect(bajarVerificado({ url: "https://dl.polyhaven.org/file/y.hdr", md5: "0".repeat(32), size: 1 }, otro)).rejects.toThrow(/suma/);
    await expect(fs.stat(otro)).rejects.toThrow();
    expect((await fs.readdir(path.join(dir, "a"))).filter((n) => n.endsWith(".tmp"))).toEqual([]);
    await expect(bajarVerificado({ url: "https://ejemplo.com/x.hdr", md5, size: 1 }, otro)).rejects.toThrow(/Poly Haven/);
  });
});

describe("escena 3D en un lugar real", () => {
  const colores = { fondo: "#101010", fondo2: null, principal: "#ff0000", acento: "#ffffff" };
  const pedido = (x: Partial<Pedido3d> = {}) => Pedido3d.parse({ plantilla: "texto", texto: "Hola", colores, ...x });
  const op = { dir: "/d", cuadros: "/c", hdri: "/h/plaza_4k.hdr", dispositivo: "cpu" as const };
  it("pide elegir el lugar y no acepta ids raros", () => {
    expect(faltaEnPedido(pedido({ fondo_salida: "lugar" }))).toMatch(/lugar/);
    expect(faltaEnPedido(pedido({ fondo_salida: "lugar", lugar: "plaza_noche" }))).toBeNull();
    expect(() => pedido({ fondo_salida: "lugar", lugar: "../../etc" })).toThrow();
  });
  it("el lugar se ve detrás sólo si se eligió y está bajado", () => {
    expect(pedidoParaBlender(pedido({ fondo_salida: "lugar", lugar: "plaza_noche" }), op)).toMatchObject({ hdri: op.hdri, hdri_visible: true, fondo_imagen: null, transparente: false });
    expect(pedidoParaBlender(pedido(), op)).toMatchObject({ hdri_visible: false });
    expect(pedidoParaBlender(pedido({ fondo_salida: "lugar", lugar: "plaza_noche" }), { ...op, hdri: null })).toMatchObject({ hdri_visible: false });
  });
});

const arch = (nombre: string) => ({ url: `https://dl.polyhaven.org/file/${nombre}`, md5: "b".repeat(32), size: 100 });

describe("fotos, texturas y modelos (función pura)", () => {
  it("las fotos de un lugar: sólo las que traen .jpg y con nombres seguros", () => {
    const files = { backplates: { DSC_2: { jpg_plain: arch("2.jpg") }, DSC_1: { jpg_plain: arch("1.jpg"), raw: arch("1.nef") }, "../x": { jpg_plain: arch("x.jpg") }, SIN_JPG: { raw: arch("s.nef") } } };
    expect(fotosDe("plaza", files).map((f) => f.id)).toEqual(["plaza/DSC_1", "plaza/DSC_2"]);
    expect(fotosDe("plaza", files)[0]!.miniatura).toMatch(/^https:\/\/cdn\.polyhaven\.com\/asset_img\/backplates\/plaza\/DSC_1\.jpg/);
    expect(fotosDe("plaza", { hdri: {} })).toEqual([]);
    expect(archivoFoto(files, "DSC_1")?.url).toMatch(/1\.jpg$/);
    expect(archivoFoto(files, "NO")).toBeNull();
  });
  it("una textura necesita color, relieve OpenGL y rugosidad en .jpg", () => {
    const files = { Diffuse: { "1k": { jpg: arch("d.jpg") } }, nor_gl: { "1k": { jpg: arch("n.jpg") } }, nor_dx: { "1k": { jpg: arch("dx.jpg") } }, Rough: { "1k": { jpg: arch("r.jpg") } } };
    expect(archivosTextura(files)).toMatchObject({ color: { url: expect.stringMatching(/d\.jpg$/) }, normal: { url: expect.stringMatching(/n\.jpg$/) } });
    expect(archivosTextura({ ...files, Rough: undefined })).toBeNull();
  });
  it("un modelo trae su .gltf y lo de al lado, sin rutas que salgan de su carpeta", () => {
    const gltf = (include: Record<string, unknown>) => ({ gltf: { "1k": { gltf: { ...arch("m.gltf"), include } } } });
    expect(archivosModelo(gltf({ "m.bin": arch("m.bin"), "textures/m_diff_1k.jpg": arch("t.jpg") }))?.incluidos.map(([r]) => r)).toEqual(["m.bin", "textures/m_diff_1k.jpg"]);
    expect(archivosModelo(gltf({ "../../fuera.bin": arch("f.bin") }))).toBeNull();
    expect(archivosModelo(gltf({ "/etc/passwd": arch("p") }))).toBeNull();
    expect(archivosModelo(gltf({ "textures/../../x.jpg": arch("x.jpg") }))).toBeNull();
    expect(archivosModelo({ blend: {} })).toBeNull();
  });
  it("lo elegido en la página apunta a ids válidos de Poly Haven", () => {
    for (const s of SUPERFICIES_3D) if (s.ph) expect(s.ph).toMatch(ID_POLYHAVEN);
    for (const a of ADORNOS_3D) {
      expect(a.modelos.length === 0 || a.modelos.length === 2).toBe(true);
      for (const m of a.modelos) expect(m.ph).toMatch(ID_POLYHAVEN);
    }
  });
});

describe("escena 3D con fotos, texturas y adornos de Poly Haven", () => {
  const colores = { fondo: "#101010", fondo2: null, principal: "#ff0000", acento: "#ffffff" };
  const producto = (x: Partial<Pedido3d> = {}) => Pedido3d.parse({ plantilla: "producto", archivo: "p.png", colores, ...x });
  const op = { dir: "/d", cuadros: "/c", hdri: null, dispositivo: "cpu" as const };
  it("la foto de fondo puede ser de un lugar real", () => {
    expect(faltaEnPedido(producto({ fondo_salida: "foto" }))).toMatch(/foto/);
    expect(faltaEnPedido(producto({ fondo_salida: "foto", foto_lugar: "plaza/DSC_1" }))).toBeNull();
    expect(() => producto({ foto_lugar: "../x/DSC_1" })).toThrow();
    const p = producto({ fondo_salida: "foto", foto_lugar: "plaza/DSC_1" });
    expect(recursosPhDe(p).foto).toBe("plaza/DSC_1");
    expect(pedidoParaBlender(p, { ...op, ph: { foto: "/ph/fotos/plaza/DSC_1.jpg" } })).toMatchObject({ fondo_imagen: "/ph/fotos/plaza/DSC_1.jpg" });
    // Una foto subida manda sobre la de Poly Haven.
    const subida = producto({ fondo_salida: "foto", foto_lugar: "plaza/DSC_1", archivo_fondo: "fondo.jpg" });
    expect(recursosPhDe(subida).foto).toBeNull();
    expect(pedidoParaBlender(subida, op).fondo_imagen).toBe("/d/entradas/fondo.jpg");
    // Con otro fondo no se usa la foto.
    expect(recursosPhDe(producto({ foto_lugar: "plaza/DSC_1" })).foto).toBeNull();
  });
  it("superficie y adornos sólo en «Tu producto», y con su crédito", () => {
    const p = producto({ superficie: "madera", adornos: "plantas" });
    const r = recursosPhDe(p);
    expect(r.textura).toBe("wood_table_001");
    expect(r.modelos.map((m) => m.ph)).toEqual(["potted_plant_02", "potted_plant_04"]);
    const tex = { color: "/t/c.jpg", normal: "/t/n.jpg", rugosidad: "/t/r.jpg" };
    expect(pedidoParaBlender(p, { ...op, ph: { superficie: tex, adornos: [{ gltf: "/m/a.gltf", alto: 2 }] } })).toMatchObject({ superficie: tex, adornos: [{ gltf: "/m/a.gltf", alto: 2 }] });
    expect(creditoPh(p)).toBe("textura «wood_table_001», modelo «potted_plant_02», modelo «potted_plant_04» de Poly Haven (CC0)");
    const texto = Pedido3d.parse({ plantilla: "texto", texto: "Hola", colores, superficie: "madera", adornos: "plantas" });
    expect(recursosPhDe(texto)).toEqual({ foto: null, textura: null, modelos: [] });
    expect(pedidoParaBlender(texto, { ...op, ph: { superficie: tex } })).toMatchObject({ superficie: null, adornos: [] });
    expect(creditoPh(producto())).toBeNull();
    expect(recursosPhDe(producto())).toEqual({ foto: null, textura: null, modelos: [] });
  });
});
