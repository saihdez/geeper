/** «Ver los dibujos antes de crear el video»: el orden de los pasos, la pausa y lo que sigue al aprobar (sin tarjeta). */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, expect, it, vi } from "vitest";
import { VIDEO_LIBRE } from "@/lib/video-libre";
import { proyectoDePrueba } from "./fixtures";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-dibujos-"));
process.env.GEEPER_DATA = dir;
process.env.GEEPER_DB = path.join(dir, "prueba.db");
const g = vi.hoisted(() => ({ ajustes: [] as Record<string, unknown>[] }));
vi.mock("@/lib/wan2gp", async (o) => ({
  ...(await o<typeof import("@/lib/wan2gp")>()),
  instalacionWan2gp: () => ({}),
  generarImagenesLote: async ({ ajustes, dirCorrida }: { ajustes: Record<string, unknown>[]; dirCorrida: string }) => {
    fs.mkdirSync(dirCorrida, { recursive: true });
    g.ajustes.push(...ajustes);
    // Una imagen distinta por escena.
    return ajustes.map((_, i) => {
      const f = path.join(dir, `dibujo-${i}.png`);
      execFileSync(process.env.GEEPER_FFMPEG ?? "ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `color=c=0x${i + 1}0${i + 1}0ff:s=72x128`, "-frames:v", "1", f]);
      return f;
    });
  },
}));

let foto = "";
beforeAll(async () => {
  execFileSync(path.join(process.cwd(), "node_modules", ".bin", "prisma"), ["db", "push"], { env: process.env, stdio: "ignore" });
  execFileSync(process.env.GEEPER_FFMPEG ?? "ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=s=320x240:d=1", "-frames:v", "1", path.join(dir, "foto.png")]);
  const { guardarMedio } = await import("@/servicios/artcraft-motor/medios");
  foto = (await guardarMedio({ ruta: path.join(dir, "foto.png") }, { origen: "subido" })).token;
}, 60_000);

const base = { tema: "una taza", formato: "9:16" as const, plantilla: VIDEO_LIBRE, estilo: "equilibrado" as const };
async function crear(mas: object) {
  const { crearProyecto } = await import("@/servicios/servicios");
  const { db } = await import("@/lib/db");
  const p = await crearProyecto({ ...base, ...mas }, { yaComprobado: true });
  const t = await db.trabajo.findFirstOrThrow({ where: { proyectoId: p.id } });
  await db.trabajo.update({ where: { id: t.id }, data: { estado: "hecho" } });
  return { p, cadena: (t.payload as { cadena: string[] }).cadena };
}

it("sin pedirlo la cadena no cambia; al pedirlo se dibuja antes del avatar y de animar", async () => {
  expect((await crear({})).cadena).toEqual(["proyecto.importar", "escenas.animar", "render.entregar"]);
  expect((await crear({ revisar: true })).cadena).toEqual(["proyecto.importar", "escenas.dibujar", "escenas.animar", "render.entregar"]);
  expect((await crear({ revisar: true, voz: { motor: "voxcpm", voz: "ana" } })).cadena.slice(0, 3)).toEqual(["proyecto.importar", "voz.regenerar", "escenas.dibujar"]);
});

it("con un elemento, todas las escenas se dibujan con sus fotos; espera el sí y sigue una sola vez", async () => {
  const { crearElemento, ElementoNuevo } = await import("@/servicios/elementos");
  const { guardarProyecto } = await import("@/lib/almacen");
  const { versionDeProyecto } = await import("@/lib/render");
  const { db } = await import("@/lib/db");
  const { escenasParaAnimar, leerEstiloGeneracion } = await import("@/servicios/animar-escenas");
  const { dibujarEscenas, esperaDibujos, seguirConDibujos } = await import("@/servicios/dibujos");
  const e = await crearElemento(ElementoNuevo.parse({ tipo: "producto", nombre: "Taza", fotos: [foto] }));
  const { p } = await crear({ revisar: true, elementos: [e.id] });
  await guardarProyecto(p.id, { ...proyectoDePrueba(), id: p.id }, "importado");
  const ctx = { dir: path.join(dir, p.slug), log: () => {} };

  expect(await dibujarEscenas(ctx, p.id, p.slug, ["escenas.animar", "render.entregar"])).toEqual({ hechas: [1, 2, 3], espera: true });
  expect(g.ajustes).toHaveLength(3);
  expect(g.ajustes[0]).toMatchObject({ image_refs: [path.join(ctx.dir, "build", "elementos", "elemento-1.png")] });
  expect(g.ajustes[0]!.prompt).toContain('Picture 1 shows the product "Taza"');
  // Animar ya no las vuelve a dibujar, y repetir el paso tampoco.
  expect((await leerEstiloGeneracion(p.slug))!.imagenes).toBeNull();
  await dibujarEscenas(ctx, p.id, p.slug, ["escenas.animar", "render.entregar"]);
  expect(g.ajustes).toHaveLength(3);

  // La persona cambia el dibujo de la escena 2 por una foto suya: también se tiene que animar.
  const { p: actual } = await versionDeProyecto(p.id);
  const suya = escenaImagen(actual, 1);
  await guardarProyecto(p.id, { ...actual, assets: { ...actual.assets, [suya.id]: { ...suya, source: "archivo", regenerar: {} } } }, "mi foto");
  expect(escenasParaAnimar((await versionDeProyecto(p.id)).p).map((x) => x.numero)).toEqual([1, 3]);

  expect(await esperaDibujos(p.slug)).toBe(true);
  const [uno, dos] = await Promise.allSettled([seguirConDibujos(p.id), seguirConDibujos(p.id)]);
  expect(uno.status).toBe("fulfilled");
  expect(dos).toMatchObject({ status: "rejected", reason: new Error("Este video ya siguió su camino.") });
  expect(escenasParaAnimar((await versionDeProyecto(p.id)).p).map((x) => x.numero)).toEqual([1, 2, 3]);
  expect(await db.trabajo.findMany({ where: { proyectoId: p.id, estado: "pendiente" } })).toMatchObject([{ tipo: "escenas.animar", payload: { cadena: ["render.entregar"] } }]);
  expect(await esperaDibujos(p.slug)).toBe(false);
}, 60_000);

function escenaImagen(p: ReturnType<typeof proyectoDePrueba>, i: number) {
  const clip = p.pistas.find((x) => x.id === "visual")!.clips[i] as { asset: string };
  return p.assets[clip.asset]!;
}

it("un video de los de antes, sin nada guardado, sigue de largo", async () => {
  const { dibujarEscenas } = await import("@/servicios/dibujos");
  expect(await dibujarEscenas({ dir, log: () => {} }, "x", "no-existe", ["render.entregar"])).toEqual({ hechas: [], espera: false });
});
