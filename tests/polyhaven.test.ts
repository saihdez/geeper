import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { faltaEnPedido, Pedido3d, pedidoParaBlender } from "@/lib/escenas3d";
import { bajarVerificado, catalogoPh, elegirHdri, lugaresDelGrupo, recursosDe, USER_AGENT } from "@/lib/polyhaven";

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
