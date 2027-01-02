import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ModeloLigero } from "@/components/modelo-ligero";
import { readFile, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { expect, it, vi } from "vitest";
import { POST } from "@/app/api/escenas-3d/modelo-ligero/route";
import { correr } from "@/lib/proceso";

vi.mock("@/lib/proceso", () => ({ correr: vi.fn() }));

function pedido(cambios = {}, perfil = "medio") {
  const json = JSON.stringify({ buffers: [{}], meshes: [{ primitives: [{}] }], ...cambios });
  const b = Buffer.alloc(20 + json.length);
  b.write("glTF");
  b.writeUInt32LE(2, 4);
  b.writeUInt32LE(b.length, 8);
  b.writeUInt32LE(json.length, 12);
  b.write("JSON" + json, 16);
  return new Request("http://localhost/api/escenas-3d/modelo-ligero?perfil=" + perfil, { method: "POST", body: b });
}

it("rechaza recursos externos, animaciones y perfiles desconocidos antes de arrancar Blender", async () => {
  for (const datos of [{ buffers: [{ uri: "../otro.bin" }] }, { images: [{ uri: "foto.png" }] },
    { skins: [{}] }, { animations: [{}] }, { meshes: [] }]) {
    expect((await POST(pedido(datos))).status).toBe(422);
  }
  expect((await POST(pedido({}, "otro"))).status).toBe(400);
  expect(correr).not.toHaveBeenCalled();
});

it("entrega el paquete y los recuentos, y borra los temporales incluso si Blender falla", async () => {
  let dir = "";
  vi.mocked(correr).mockImplementationOnce(async (_, args) => {
    dir = args.at(-2)!;
    expect(args.at(-1)).toBe("ligero");
    expect((await readFile(path.join(dir, "entrada.glb"))).toString("ascii", 0, 4)).toBe("glTF");
    expect((await POST(pedido())).status).toBe(409);
    await writeFile(path.join(dir, "modelo.zip"), "paquete");
    await writeFile(path.join(dir, "informe.json"), JSON.stringify({ original: 3000, niveles: [1500, 675, 225] }));
    return { codigo: 0, stdout: "", stderr: "" };
  });
  const r = await POST(pedido({}, "ligero"));
  expect(await r.text()).toBe("paquete");
  expect(r.headers.get("X-Triangulos")).toBe("3000,1500,675,225");
  await expect(access(dir)).rejects.toThrow();
  vi.mocked(correr).mockImplementationOnce(async (_, args) => {
    dir = args.at(-2)!;
    throw new Error("Sin Blender");
  });
  expect((await POST(pedido())).status).toBe(500);
  await expect(access(dir)).rejects.toThrow();
});

it("ofrece las dos etapas de IA o permite usar directamente el GLB del workflow", () => {
  const html = renderToStaticMarkup(createElement(ModeloLigero));
  expect(html).toContain("categoria=Im%C3%A1genes");
  expect(html).toContain("categoria=3D");
  expect(html).toContain('accept=".glb"');
  expect(html).toContain("CodeWalker");
  const resultado = renderToStaticMarkup(createElement(ModeloLigero, { origen: "/modelo.glb" }));
  expect(resultado).not.toContain('type="file"');
  expect(resultado).toContain("Optimizar modelo");
});
