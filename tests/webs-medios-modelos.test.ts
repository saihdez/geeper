/** Los modelos 3D de una web copiada: se incrustan sus piezas y lo incompleto se descarta. */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Response } from "playwright-core";
import { expect, it } from "vitest";
import { RecursosWeb } from "@/servicios/webs/medios";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
const glb = (json: object, version = 2) => {
  let texto = Buffer.from(JSON.stringify(json));
  texto = Buffer.concat([texto, Buffer.alloc((4 - texto.length % 4) % 4, 32)]);
  const b = Buffer.concat([Buffer.alloc(20), texto, Buffer.from("resto del binario ")]);
  b.write("glTF"); b.writeUInt32LE(version, 4); b.writeUInt32LE(b.length, 8); b.writeUInt32LE(texto.length, 12); b.write("JSON", 16);
  return b;
};
const base = { asset: { version: "2.0" }, scenes: [{}] };

it("incrusta texturas y buffers, y rehace la cabecera del GLB", async () => {
  const r = new RecursosWeb();
  const poner = (url: string, b: Buffer) => r.recibir({ url: () => "https://a.com/" + url, ok: () => true, headers: () => ({ "content-type": "model/x" }), body: async () => b, request: () => ({ redirectedFrom: () => null }) } as unknown as Response);
  await poner("igual.glb", glb(base));
  await poner("foto.glb", glb({ ...base, images: [{ uri: "f.png" }] }));
  await poner("suelto.gltf", Buffer.from(JSON.stringify({ ...base, buffers: [{ uri: "v.bin" }] })));
  await poner("f.png", png);
  await poner("v.bin", Buffer.from("datos"));
  await poner("falta.gltf", Buffer.from(JSON.stringify({ ...base, buffers: [{ uri: "no-esta.bin" }] })));
  await poner("viejo.glb", glb(base, 1));
  await poner("sin-escenas.gltf", Buffer.from(JSON.stringify({ asset: { version: "2.0" } })));
  r.prepararModelos();
  expect([...r.modelos.keys()].map((u) => u.split("/").pop())).toEqual(["igual.glb", "foto.glb", "suelto.gltf"]);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-modelos-"));
  try {
    await r.escribir(dir);
    const leer = (url: string) => fs.readFile(path.join(dir, path.basename(r.modelos.get("https://a.com/" + url)!)));
    expect((await leer("igual.glb")).equals(glb(base))).toBe(true);
    const foto = await leer("foto.glb");
    const largo = foto.readUInt32LE(12);
    expect([foto.readUInt32LE(8), largo % 4]).toEqual([foto.length, 0]);
    expect(JSON.parse(foto.toString("utf8", 20, 20 + largo)).images[0].uri).toBe("data:image/png;base64," + png.toString("base64"));
    expect(foto.toString("utf8", 20 + largo)).toBe("resto del binario ");
    expect(JSON.parse(String(await leer("suelto.gltf"))).buffers[0].uri).toBe("data:application/octet-stream;base64," + Buffer.from("datos").toString("base64"));
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
