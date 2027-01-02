import { chmod, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/modelos-3d/exportar/route";
import { CARAS_LIVIANO, NIVELES_LIVIANO, PedidoFoto3d } from "@/lib/foto3d-catalogo";
import { guardarMedio, leerMedio } from "@/servicios/artcraft-motor/medios";
import { TIPO_LIVIANO, TIPOS_ESTUDIO, TIPOS_MOTOR } from "@/servicios/artcraft-motor/trabajos";
import { PedidoEstudio } from "@/servicios/estudio-imagenes";
import { crearLiviano, leerPaso } from "@/servicios/liviano3d";
import { contarMalla, listarModelos3d } from "@/servicios/modelos3d";

/** Un cuadrado: 4 vértices y 2 caras (sólo el índice del archivo). */
function glb(): Buffer {
  const t = Buffer.from(JSON.stringify({ asset: { version: "2.0" }, meshes: [{ primitives: [{ indices: 1, attributes: { POSITION: 0 } }] }], accessors: [{ count: 4 }, { count: 6 }] }));
  const cuerpo = Buffer.concat([t, Buffer.alloc((4 - (t.length % 4)) % 4, 0x20)]);
  const cab = Buffer.alloc(20);
  cab.write("glTF", 0, "latin1");
  cab.writeUInt32LE(2, 4);
  cab.writeUInt32LE(20 + cuerpo.length, 8);
  cab.writeUInt32LE(cuerpo.length, 12);
  cab.write("JSON", 16, "latin1");
  return Buffer.concat([cab, cuerpo]);
}

describe("versión liviana de un modelo 3D", () => {
  let dir = "";
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "geeper-liviano-prueba-"));
    vi.stubEnv("GEEPER_DATA", dir);
    // Blender de mentira: copia el modelo, o avisa y falla.
    const bin = path.join(dir, "blender");
    await writeFile(bin, `#!/bin/bash
for a in "$@"; do [ "$a" = --version ] && { echo "Blender 5.2.5 LTS"; exit 0; }; done
while [ "$1" != -- ]; do shift; done
[ -n "$PRUEBA_AVISO" ] && { echo "AVISO $PRUEBA_AVISO"; exit 1; }
echo "PASO 0.4 Pasando el relieve"; cp "$2" "$3"
`);
    await chmod(bin, 0o755);
    vi.stubEnv("GEEPER_BLENDER", bin);
  });
  afterEach(() => vi.stubEnv("PRUEBA_AVISO", ""));
  afterAll(async () => {
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  });
  const subir = () => guardarMedio({ bytes: glb() }, { origen: "subido", nombre: "Dragón", categoria: "object" });
  const pasos = async () => (await readdir(os.tmpdir())).filter((n) => /^geeper-(liviano-(?!prueba)|exportar3d-)/.test(n)).sort();

  it("cuenta caras y vértices, con y sin índices, y no inventa si el archivo no lo dice", () => {
    expect(contarMalla({ meshes: [{ primitives: [{ indices: 1, attributes: { POSITION: 0 } }, { attributes: { POSITION: 1 } }] }], accessors: [{ count: 4 }, { count: 6 }] })).toEqual({ caras: 4, vertices: 10 });
    expect(contarMalla({ meshes: [{ primitives: [{ mode: 1, attributes: { POSITION: 0 } }] }], accessors: [{ count: 4 }] })).toBeNull();
    expect(contarMalla({})).toBeNull();
  });

  it("lee el avance de Blender", () => {
    expect(leerPaso("PASO 0.4 Pasando el relieve")).toEqual({ etapa: "Pasando el relieve", avance: 0.4 });
    expect(leerPaso("Fra:1 Mem:20M")).toBeNull();
  });

  it("guarda la copia enlazada a su original, que queda como estaba", async () => {
    const m = await subir();
    const antes = await pasos();
    const avances: [string, number][] = [];
    const r = await crearLiviano({ log: () => {}, avanzar: (e, a) => avances.push([e, a]) }, "t1", { liviano: { modelo: m.token, nivel: "medio" } });
    expect(avances).toEqual([["Pasando el relieve", 0.4]]);
    expect(await leerMedio(r.medios[0]!)).toMatchObject({ clase: "mesh", nombre: "Dragón (liviano)", deModelo: m.token, trabajo: "t1", categoria: "object" });
    expect((await listarModelos3d()).find((x) => x.token === r.medios[0])).toMatchObject({ deModelo: m.token, malla: { caras: 2, vertices: 4 } });
    expect((await leerMedio(m.token))?.nombre).toBe("Dragón");
    expect(await pasos()).toEqual(antes);
  });

  it("si Blender avisa por qué no puede, la persona ve ese motivo y no queda nada a medias", async () => {
    const m = await subir();
    const antes = [await pasos(), (await listarModelos3d()).length];
    vi.stubEnv("PRUEBA_AVISO", "Este modelo tiene animación.");
    await expect(crearLiviano({ log: () => {} }, "t2", { liviano: { modelo: m.token, nivel: "minimo" } })).rejects.toThrow(/^Este modelo tiene animación\.$/);
    expect([await pasos(), (await listarModelos3d()).length]).toEqual(antes);
    await expect(crearLiviano({ log: () => {} }, "t3", { liviano: { modelo: `m_${"0".repeat(32)}`, nivel: "medio" } })).rejects.toThrow(/ya no está/);
  });

  it("descarga en otros formatos con el nombre del modelo", async () => {
    const m = await subir();
    const r = await GET(new Request(`http://x/api/modelos-3d/exportar?m=${m.token}&formato=obj`));
    expect(r.status).toBe(200);
    expect(decodeURIComponent(r.headers.get("content-disposition")!)).toContain("Dragón.zip");
    expect((await r.arrayBuffer()).byteLength).toBe(glb().length);
    for (const malo of [`m=${m.token}&formato=exe`, "m=../../x&formato=stl"]) expect((await GET(new Request(`http://x/?${malo}`))).status).toBe(400);
  });

  it("los pedidos: niveles conocidos, y ArtCraft no ve estos trabajos", () => {
    const m = `m_${"0".repeat(32)}`;
    const clave = "3f1c2b8a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
    expect(PedidoEstudio.safeParse({ herramienta: "liviano", modelo: m, nivel: "medio", clave }).success).toBe(true);
    expect(PedidoEstudio.safeParse({ herramienta: "liviano", modelo: m, nivel: "otro", clave }).success).toBe(false);
    expect(PedidoFoto3d.parse({ modo: "objeto", imagen: m }).liviano).toBeUndefined();
    expect(NIVELES_LIVIANO.map((n) => CARAS_LIVIANO[n].caras)).toEqual([2_000, 8_000, 30_000]);
    expect(TIPOS_MOTOR).not.toContain(TIPO_LIVIANO);
    expect(TIPOS_ESTUDIO).toContain(TIPO_LIVIANO);
  });
});
