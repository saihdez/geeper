/** El puente con Firefly: el pedido que se copia, qué descargas se ven y cómo entra cada una a su escena. */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, expect, it, vi } from "vitest";
import { pedidoFirefly, QUE_FIREFLY, urlFirefly } from "@/lib/firefly";
import { proyectoDePrueba } from "./fixtures";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-firefly-"));
const descargas = path.join(dir, "Descargas");
process.env.GEEPER_DATA = dir;
process.env.GEEPER_DB = path.join(dir, "prueba.db");
process.env.GEEPER_DESCARGAS = descargas;
vi.mock("@/lib/caras", async (o) => ({ ...(await o<typeof import("@/lib/caras")>()), conFocos: async (_: unknown, p: unknown) => ({ p }) }));

const ffmpeg = (...args: string[]) => execFileSync(process.env.GEEPER_FFMPEG ?? "ffmpeg", ["-v", "error", "-y", ...args]);
const viejo = new Date("2026-01-01");
beforeAll(async () => {
  execFileSync(path.join(process.cwd(), "node_modules", ".bin", "prisma"), ["db", "push"], { env: process.env, stdio: "ignore" });
  fs.mkdirSync(path.join(descargas, "carpeta.mp4"), { recursive: true });
  ffmpeg("-f", "lavfi", "-i", "testsrc=s=144x256:d=4:r=30", "-pix_fmt", "yuv420p", path.join(descargas, "Firefly toma.mp4"));
  ffmpeg("-f", "lavfi", "-i", "sine=d=2", path.join(descargas, "ola.wav"));
  for (const f of ["contrato.pdf", "a medias.mp4.crdownload"]) fs.writeFileSync(path.join(descargas, f), "x");
  fs.writeFileSync(path.join(descargas, "vacio.mp4"), "");
}, 60_000);

it("el pedido dice qué se ve, cuánto dura y con qué forma; sin descripción usa lo que se dice", () => {
  expect(pedidoFirefly("video", { descripcion: "a lighthouse at dusk.", texto: "x", segundos: 4.2 }, "9:16")).toMatch(/^a lighthouse at dusk\. Una sola toma.*5 segundos\. Formato vertical 9:16\. Sin textos/);
  expect(pedidoFirefly("image", { descripcion: null, texto: "Un faro solo.", segundos: 3 }, "1:1")).toMatch(/^Un faro solo\. Fotografía.*cuadrado 1:1/);
  expect(pedidoFirefly("audio", { descripcion: "", texto: "Olas", segundos: 3 }, "16:9")).toBe("Sonido ambiente de esta escena, sin voces ni música: Olas. Dura 3 segundos.");
  for (const q of QUE_FIREFLY) expect(new URL(urlFirefly(q)).host).toBe("firefly.adobe.com");
});

it("sólo se ven fotos, videos y sonidos terminados que llegaron desde que se abrió el panel", async () => {
  const { descargasNuevas } = await import("@/servicios/firefly");
  expect((await descargasNuevas(viejo.getTime())).map((d) => d.nombre).sort()).toEqual(["Firefly toma.mp4", "ola.wav"]);
  expect(await descargasNuevas(Date.now() + 60_000)).toEqual([]);
});

it("un video reemplaza la escena y un sonido entra donde empieza; un nombre inventado no sale de Descargas", async () => {
  const { db } = await import("@/lib/db");
  const { crearCarpetas, guardarProyecto } = await import("@/lib/almacen");
  const { versionDeProyecto } = await import("@/lib/render");
  const { escenasEnLinea } = await import("@/lib/linea");
  const { ponerDescarga } = await import("@/servicios/firefly");
  await crearCarpetas("faro");
  const { id } = await db.proyecto.create({ data: { slug: "faro", nombre: "Faro", tema: "x", formato: "9:16", plantilla: "x" } });
  await guardarProyecto(id, { ...proyectoDePrueba(), id }, "Primera");
  const abrir = async () => ({ id, dir: path.join(dir, "faro"), p: (await versionDeProyecto(id)).p });
  const desde = viejo.getTime();

  for (const nombre of ["../prueba.db", "contrato.pdf", "/etc/passwd"]) await expect(ponerDescarga(await abrir(), { escena: "e02", nombre, desde }, () => {})).rejects.toThrow("ya no está en Descargas");
  await ponerDescarga(await abrir(), { escena: "e02", nombre: "Firefly toma.mp4", desde }, () => {});
  await ponerDescarga(await abrir(), { escena: "e02", nombre: "ola.wav", desde }, () => {});
  const { p } = await abrir();
  const e = escenasEnLinea(p)[1]!;
  const video = p.assets[e.visual.asset]!;
  expect(video).toMatchObject({ tipo: "video", source: "archivo", regenerar: { motor: "firefly", nombreOriginal: "Firefly toma.mp4" } });
  expect(video.licencia).toContain("Adobe Firefly");
  expect(fs.existsSync(path.join(dir, "faro", video.ruta))).toBe(true);
  expect(p.pistas.find((x) => x.id === "efectos")!.clips).toMatchObject([{ inicio: e.inicio }]);
  // La descarga de la persona sigue en su carpeta.
  expect(fs.existsSync(path.join(descargas, "ola.wav"))).toBe(true);
}, 60_000);
