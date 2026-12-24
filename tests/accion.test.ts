/** «Una escena de acción»: las tomas quedan encadenadas y unidas en un proyecto (sin la tarjeta: videos de prueba). */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { PLANTILLAS_INICIALES } from "@/lib/plantillas";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-accion-"));
process.env.GEEPER_DATA = dir;
process.env.GEEPER_DB = path.join(dir, "prueba.db");

beforeAll(async () => {
  execFileSync(path.join(process.cwd(), "node_modules", ".bin", "prisma"), ["db", "push"], { env: process.env, stdio: "ignore" });
  const { db } = await import("@/lib/db");
  const base = PLANTILLAS_INICIALES[0]!;
  await db.plantilla.create({ data: { slug: base.slug, nombre: base.nombre, datos: base.datos } });
}, 60_000);

describe("escena de acción", () => {
  it("pide el proyecto, une las tomas y deja el video listo para mirar", async () => {
    const { db } = await import("@/lib/db");
    const { guardarAccion, normalizar, pedirAccion, ultimoCuadro } = await import("@/servicios/accion");
    const { leerProyecto } = await import("@/lib/almacen");
    const { probar } = await import("@/lib/media");
    const pedido = { que: "Un gato corre por el techo y salta a la piscina", formato: "9:16" as const, tomas: 2 };
    const p = await pedirAccion(pedido);
    expect(await db.trabajo.findFirst({ where: { proyectoId: p.id } })).toMatchObject({ tipo: "accion.crear", usaGpu: true, motor: "mpt" });

    // Tamaños y cuadros por segundo distintos, como salen de los dos modelos.
    const tomas = [["480x832", 32], ["704x1280", 24]].map(([s, r], i) => {
      const crudo = path.join(dir, `crudo-${i}.mp4`);
      execFileSync(process.env.GEEPER_FFMPEG ?? "ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `testsrc=s=${s}:r=${r}:d=1`, "-pix_fmt", "yuv420p", crudo]);
      return { crudo, ruta: path.join(dir, `toma-${i}.mp4`), prompt: "The cat runs" };
    });
    for (const t of tomas) await normalizar(t.crudo, t.ruta, "9:16");
    const png = path.join(dir, "ultimo.png");
    await ultimoCuadro(tomas[0]!.ruta, png);
    expect(await probar(png)).toMatchObject({ ancho: 1080, alto: 1920 });

    const carpeta = path.join(dir, p.slug);
    await guardarAccion({ dir: carpeta }, p.id, pedido, tomas);
    const g = (await leerProyecto(p.slug))!;
    expect(Object.keys(g.escenas)).toEqual(["e01", "e02"]);
    const fila = await db.proyecto.findUniqueOrThrow({ where: { id: p.id }, include: { renders: true } });
    expect(fila.estado).toBe("ensamblado");
    const final = await probar(path.join(carpeta, fila.renders[0]!.ruta));
    expect(final).toMatchObject({ ancho: 1080, alto: 1920 });
    expect(final.duracion).toBeCloseTo(2, 0);
  }, 60_000);
});
