/** «Elementos» y «Comparar dos modelos»: qué se guarda, qué recibe el modelo y qué se rechaza (sin tarjeta). */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, expect, it, vi } from "vitest";
import { promptConElementos, repartirFotos } from "@/lib/elementos";
import type { Plan } from "@/servicios/artcraft-motor/catalogo";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-elementos-"));
process.env.GEEPER_DATA = dir;
process.env.GEEPER_DB = path.join(dir, "prueba.db");

const g = vi.hoisted(() => ({ imagenes: [] as Record<string, unknown>[], origen: "descripcion", listos: ["flux3", "krea2"] }));
vi.mock("@/lib/instalar-wan2gp", async (o) => ({ ...(await o<typeof import("@/lib/instalar-wan2gp")>()), revisarWan2gp: () => ({ falta: null }) }));
vi.mock("@/lib/wan2gp", async (o) => ({
  ...(await o<typeof import("@/lib/wan2gp")>()),
  instalacionWan2gp: () => ({}), faltaEnInstalacion: () => "no hay",
  estadoModelos: () => Object.fromEntries(g.listos.map((m) => [m, "listo"])),
}));
vi.mock("@/lib/avatares", async (o) => {
  const real = await o<typeof import("@/lib/avatares")>();
  const avatar = () => ({ id: "ana-1", nombre: "Ana", origen: g.origen, estilo: "realista", licencia: "x", actualizado: "2026-12-28" });
  return { ...real, listarAvatares: async () => [avatar()], leerAvatar: async () => avatar(), rutaRetrato: () => path.join(dir, "foto.png") };
});

let foto = "";
beforeAll(async () => {
  execFileSync(path.join(process.cwd(), "node_modules", ".bin", "prisma"), ["db", "push"], { env: process.env, stdio: "ignore" });
  execFileSync(process.env.GEEPER_FFMPEG ?? "ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=320x240:d=1", "-frames:v", "1", path.join(dir, "foto.png")]);
  const { guardarMedio } = await import("@/servicios/artcraft-motor/medios");
  foto = (await guardarMedio({ ruta: path.join(dir, "foto.png") }, { origen: "subido" })).token;
}, 60_000);

const clave = () => crypto.randomUUID();
const planDe = async (id: string) => {
  const { db } = await import("@/lib/db");
  return (await db.trabajo.findUniqueOrThrow({ where: { id } })).payload as { plan: Extract<Plan, { clase: "image" }>; que?: string };
};

it("las tres fotos se reparten: primero una de cada uno", () => {
  expect(repartirFotos([3])).toEqual([3]);
  expect(repartirFotos([3, 1])).toEqual([2, 1]);
  expect(repartirFotos([3, 3, 3])).toEqual([1, 1, 1]);
  expect(repartirFotos([1, 1])).toEqual([1, 1]);
  expect(repartirFotos([3, 2], 2)).toEqual([1, 1]);
  expect(repartirFotos([1, 1, 1], 2)).toEqual([1, 1, 0]);
});

it("al modelo se le dice qué hay en cada foto y qué no puede cambiar", () => {
  const p = promptConElementos("sobre una mesa.", [{ tipo: "producto", nombre: "Taza «azul»", detalle: "cerámica", fotos: 2 }, { tipo: "lugar", nombre: "Café", detalle: "", fotos: 1 }]);
  expect(p).toContain('Picture 1 and Picture 2 show the product "Taza azul" (cerámica). Picture 3 shows the place "Café"');
  expect(p).toContain("not a collage: sobre una mesa. Keep exactly the same shape");
  expect(p).not.toContain("the person");
});

it("guarda una copia propia de la foto: borrar la original no lo rompe, y una persona pide permiso", async () => {
  const { borrarElemento, crearElemento, ElementoNuevo, listarElementos } = await import("@/servicios/elementos");
  const { leerMedio, quitarMedio } = await import("@/servicios/artcraft-motor/medios");
  const { pedirImagenShady, PedidoShady } = await import("@/servicios/shady/imagenes");
  expect(ElementoNuevo.safeParse({ tipo: "persona", nombre: "Ana", fotos: [foto] }).success).toBe(false);
  expect(ElementoNuevo.safeParse({ tipo: "producto", nombre: " ", fotos: [foto] }).success).toBe(false);
  const e = await crearElemento(ElementoNuevo.parse({ tipo: "producto", nombre: "Taza", fotos: [foto] }));
  expect(e.fotos[0]).not.toBe(foto);
  await quitarMedio(foto);
  expect((await listarElementos()).map((x) => x.id)).toEqual([e.id, "av_ana-1"]);

  const { plan, que } = await planDe(await pedirImagenShady(PedidoShady.parse({ pedido: "en una mesa", elementos: [e.id, "av_ana-1"], clave: clave() })));
  expect(plan.referencias).toHaveLength(2);
  expect(plan.referencias[0]).toBe(e.fotos[0]);
  expect(plan.prompt).toContain('Picture 2 shows the person "Ana"');
  expect(que).toBe("en una mesa");

  await borrarElemento(e.id);
  expect((await leerMedio(e.fotos[0]!))?.quitado).toBeTruthy();
  await expect(pedirImagenShady(PedidoShady.parse({ pedido: "en una mesa", elementos: [e.id], clave: clave() }))).rejects.toThrow("ya no está");
});

it("donde no salen personas reales, un avatar hecho de una foto se rechaza", async () => {
  const { fotosDeElementos } = await import("@/servicios/elementos");
  await expect(fotosDeElementos(["av_ana-1"], { sinReales: true })).resolves.toMatchObject({ grupos: [{ fotos: 1 }] });
  g.origen = "foto";
  await expect(fotosDeElementos(["av_ana-1"], { sinReales: true })).rejects.toThrow("personas inventadas");
});

it("comparar: el mismo pedido y la misma semilla con dos modelos bajados, y cada imagen dice cuál la hizo", async () => {
  const { comoTrabajoImagen, pedirImagenShady, PedidoShady } = await import("@/servicios/shady/imagenes");
  const { generarParaArtcraft } = await import("@/servicios/artcraft-motor/generar");
  const { leerMedio } = await import("@/servicios/artcraft-motor/medios");
  const { db } = await import("@/lib/db");
  const pedir = (comparar: [string, string]) => pedirImagenShady(PedidoShady.parse({ pedido: "un gato dibujado", formato: "vertical", comparar, clave: clave() }));
  await expect(pedir(["flux3", "flux3"])).rejects.toThrow("dos modelos distintos");
  await expect(pedir(["flux3", "hidream"])).rejects.toThrow("dos modelos distintos");
  const id = await pedir(["flux3", "krea2"]);
  const r = await generarParaArtcraft({ dir, log: () => {} } as never, id, await planDe(id), {
    imagenes: async (o) => { g.imagenes.push(o.ajustes); return [path.join(dir, "foto.png")]; }, plano: async () => "",
  });
  expect(g.imagenes.map((a) => a.model_type)).toEqual(["flux3_klein", "krea2_turbo"]);
  expect(g.imagenes[0]).toMatchObject({ prompt: "un gato dibujado", seed: g.imagenes[1]!.seed, resolution: "896x1600" });
  expect(await Promise.all(r.medios.map(async (t) => (await leerMedio(t))?.motor))).toEqual(["FLUX 3 Klein", "Krea 2 Turbo"]);
  const fila = await db.trabajo.findUniqueOrThrow({ where: { id } });
  expect(comoTrabajoImagen(fila)).toMatchObject({ cantidad: 2, modelos: ["FLUX 3 Klein", "Krea 2 Turbo"] });
});
