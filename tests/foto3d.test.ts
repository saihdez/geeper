import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ponerFondo } from "@/servicios/artcraft-motor/generar";
import { guardarMedio, leerMedio } from "@/servicios/artcraft-motor/medios";
import { PedidoEstudio } from "@/servicios/estudio-imagenes";
import { crearFoto3d, listoFoto3d, type PiezasFoto3d } from "@/servicios/foto3d";
import { MODOS_FOTO3D, pareceFoto360 } from "@/lib/foto3d-catalogo";
import { grafoFoto3d, MODELOS_FOTO3D } from "@/lib/foto3d-grafos";
import { glbSinReferencias, listarModelos3d, subirModelo3d } from "@/servicios/modelos3d";
import { correr } from "@/lib/proceso";
import { FFMPEG } from "@/lib/rutas";
import { GET, POST } from "@/app/api/biblioteca/carpetas/route";

const CLAVE = "3f1c2b8a-4d5e-4f60-8a7b-9c0d1e2f3a4b";

/** Un GLB mínimo: la cabecera y su parte JSON. */
function glb(json: unknown): Buffer {
  const t = Buffer.from(JSON.stringify(json));
  const cuerpo = Buffer.concat([t, Buffer.alloc((4 - (t.length % 4)) % 4, 0x20)]);
  const cab = Buffer.alloc(20);
  cab.write("glTF", 0, "latin1");
  cab.writeUInt32LE(2, 4);
  cab.writeUInt32LE(20 + cuerpo.length, 8);
  cab.writeUInt32LE(cuerpo.length, 12);
  cab.write("JSON", 16, "latin1");
  return Buffer.concat([cab, cuerpo]);
}
const BIEN = glb({ asset: { version: "2.0" }, meshes: [{ primitives: [] }] });

describe("los pedidos a ComfyUI", () => {
  it.each(MODOS_FOTO3D)("%s: cada enlace llega a un paso que existe y todos terminan en guardar", (modo) => {
    const g = grafoFoto3d(modo, { imagen: "f.png", semilla: 1, prefijo: "3d/x", detalle: "alto" });
    const usados = new Set<string>();
    for (const [id, n] of Object.entries(g)) for (const v of Object.values(n.inputs)) {
      if (!Array.isArray(v)) continue;
      expect(Object.keys(g), `${id} → ${v[0]}`).toContain(v[0]);
      usados.add(v[0] as string);
    }
    expect(Object.keys(g).filter((id) => !usados.has(id))).toEqual(["guardar"]);
    // Todo modelo que nombra la receta está en la lista de descargas, y al revés.
    const texto = JSON.stringify(g);
    for (const m of MODELOS_FOTO3D[modo]) expect(texto).toContain(m.nombre);
    for (const [nombre] of texto.matchAll(/[\w.-]+\.safetensors/g)) expect(MODELOS_FOTO3D[modo].map((m) => m.nombre)).toContain(nombre);
  });

  it("reconoce una panorámica 360° por su forma", () => {
    expect(pareceFoto360(4096, 2048)).toBe(true);
    expect(pareceFoto360(1920, 1080)).toBe(false);
    expect(pareceFoto360(null, 10)).toBe(false);
  });
});

describe("con la biblioteca", () => {
  let dir = "";
  let foto = "";
  const antes = process.env.GEEPER_DATA;
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "geeper-foto3d-"));
    process.env.GEEPER_DATA = dir;
    foto = path.join(dir, "foto.png");
    await correr(FFMPEG, ["-v", "error", "-f", "lavfi", "-i", "color=c=red:s=64x32", "-frames:v", "1", foto]);
  });
  afterAll(async () => {
    if (antes === undefined) delete process.env.GEEPER_DATA;
    else process.env.GEEPER_DATA = antes;
    await rm(dir, { recursive: true, force: true });
  });
  const subirFoto = () => guardarMedio({ ruta: foto }, { origen: "subido", nombre: "taza.png" });

  /** ComfyUI de mentira: deja un GLB donde lo dejaría el de verdad. */
  const piezas = (comfy: string, conSalida = true): PiezasFoto3d => ({
    dir: comfy,
    bajar: async () => {},
    ejecutar: (async (_ctx: unknown, op: { id: string; pedido: (u: string) => Promise<Record<string, unknown>> }) => {
      const g = (await op.pedido("")) as { foto: { inputs: { image: string } } };
      expect(existsSync(path.join(comfy, "input", g.foto.inputs.image))).toBe(true);
      if (!conSalida) return { outputs: {} };
      await mkdir(path.join(comfy, "output", "3d"), { recursive: true });
      await writeFile(path.join(comfy, "output", "3d", `${op.id}.glb`), BIEN);
      return { outputs: { guardar: { "3d": [{ filename: `${op.id}.glb`, subfolder: "3d", type: "output" }] } } };
    }) as unknown as PiezasFoto3d["ejecutar"],
  });

  it("guarda el modelo en la biblioteca y no deja archivos de paso", async () => {
    const m = await subirFoto();
    const comfy = path.join(dir, "comfy");
    const ctx = { log: () => {} } as never;
    const r = await crearFoto3d(ctx, "t1", { foto3d: { modo: "lugar", imagen: m.token } }, piezas(comfy));
    expect(await leerMedio(r.medios[0]!)).toMatchObject({ clase: "mesh", tipo: "glb", nombre: "taza (3D)", motor: "MoGe 2", categoria: "location", trabajo: "t1" });
    expect(await readdir(path.join(comfy, "input"))).toEqual([]);
    expect(await readdir(path.join(comfy, "output", "3d"))).toEqual([]);
    await expect(crearFoto3d(ctx, "t2", { foto3d: { modo: "forma", imagen: m.token } }, piezas(comfy, false))).rejects.toThrow(/No salió ningún modelo/);
    expect(await readdir(path.join(comfy, "input"))).toEqual([]);
    await expect(crearFoto3d(ctx, "t3", { foto3d: { modo: "objeto", imagen: "m_" + "0".repeat(32) } }, piezas(comfy))).rejects.toThrow(/Ya no está la foto/);
  });

  it("dice qué falta bajar mirando el disco", () => {
    const l = listoFoto3d(path.join(dir, "vacio"));
    expect(l.comfyui).toBe(false);
    expect(l.porBajar.objeto).toBeGreaterThan(9e9);
    expect(l.porBajar.lugar).toBeLessThan(1e9);
  });

  it("sólo acepta un GLB entero y sin direcciones de afuera", async () => {
    expect(glbSinReferencias(BIEN)).toBe(true);
    expect(glbSinReferencias(glb({ meshes: [{}], images: [{ uri: "http://x/y.png" }] }))).toBe(false);
    expect(glbSinReferencias(glb({ meshes: [{}], buffers: [{ uri: "../../secreto.bin" }] }))).toBe(false);
    expect(glbSinReferencias(glb({ meshes: [] }))).toBe(false);
    expect(glbSinReferencias(BIEN.subarray(0, 30))).toBe(false);
    await expect(subirModelo3d(Buffer.from("hola"), "x.glb")).rejects.toThrow(/GLB/);
    const m = await subirModelo3d(BIEN, "Mi silla.glb");
    expect(m.nombre).toBe("Mi silla");
    expect((await listarModelos3d()).map((x) => x.token)).toContain(m.token);
  });

  it("cambia el fondo por un color o por otra imagen, sin tocar lo de delante", async () => {
    const recorte = path.join(dir, "recorte.png");
    // Mitad izquierda verde opaca; la derecha, transparente.
    await correr(FFMPEG, ["-v", "error", "-y", "-f", "lavfi", "-i", "color=c=0x00ff00:s=64x32,format=rgba,geq=r='0':g='255':b='0':a='if(lt(X,32),255,0)'", "-frames:v", "1", recorte]);
    const pixeles = async (f: string) => {
      const crudo = path.join(dir, "crudo.rgb");
      await correr(FFMPEG, ["-v", "error", "-y", "-i", f, "-f", "rawvideo", "-pix_fmt", "rgb24", crudo]);
      const b = await readFile(crudo);
      expect(b.length).toBe(64 * 32 * 3);
      const en = (x: number) => [...b.subarray((16 * 64 + x) * 3, (16 * 64 + x) * 3 + 3)];
      return { izq: en(8), der: en(56) };
    };
    const cerca = (a: number[], b: number[]) => a.forEach((v, i) => expect(Math.abs(v - b[i]!)).toBeLessThan(6));
    const salida = path.join(dir, "salida.png");
    await ponerFondo(recorte, { ancho: 64, alto: 32 }, { color: "#0000ff" }, salida);
    let p = await pixeles(salida);
    cerca(p.izq, [0, 255, 0]);
    cerca(p.der, [0, 0, 255]);
    await ponerFondo(recorte, { ancho: 64, alto: 32 }, { ruta: foto }, salida);
    p = await pixeles(salida);
    cerca(p.izq, [0, 255, 0]);
    expect(p.der[0]).toBeGreaterThan(240);
  });

  it("las carpetas: crear, mover, sacar y borrar sin perder lo de adentro", async () => {
    const m = await subirFoto();
    const hacer = async (cuerpo: unknown) => {
      const r = await POST(new Request("http://x", { method: "POST", body: JSON.stringify(cuerpo) }));
      return { estado: r.status, ...((await r.json()) as { carpetas: { token: string; nombre: string; medios: string[] }[] }) };
    };
    const a = (await hacer({ accion: "crear", nombre: "Tazas" })).carpetas[0]!;
    const b = (await hacer({ accion: "crear", nombre: "Zapatos" })).carpetas[1]!;
    await hacer({ accion: "mover", medio: m.token, carpeta: a.token });
    // Está en una sola carpeta a la vez.
    const r = await hacer({ accion: "mover", medio: m.token, carpeta: b.token });
    expect(r.carpetas.map((c) => c.medios)).toEqual([[], [m.token]]);
    expect((await hacer({ accion: "mover", medio: m.token, carpeta: "no-existe" })).estado).toBeGreaterThanOrEqual(400);
    expect((await hacer({ accion: "borrar", carpeta: b.token })).carpetas.map((c) => c.nombre)).toEqual(["Tazas"]);
    expect(await leerMedio(m.token)).not.toBeNull();
    expect(((await (await GET()).json()) as { carpetas: unknown[] }).carpetas).toHaveLength(1);
  });
});

it("el estudio valida lo de 3D y el fondo nuevo", () => {
  const imagen = "m_" + "a".repeat(32);
  const bien = (o: object) => PedidoEstudio.safeParse({ imagen, clave: CLAVE, ...o }).success;
  expect(bien({ herramienta: "foto3d", modo: "objeto" })).toBe(true);
  expect(bien({ herramienta: "foto3d", modo: "lugar" })).toBe(false);
  expect(bien({ herramienta: "lugar3d", modo: "lugar360" })).toBe(true);
  expect(bien({ herramienta: "fondo", poner: { tipo: "color", color: "#12ab9F" } })).toBe(true);
  expect(bien({ herramienta: "fondo", poner: { tipo: "color", color: "red;x" } })).toBe(false);
  expect(bien({ herramienta: "fondo", poner: { tipo: "describir", texto: "  " } })).toBe(false);
});
