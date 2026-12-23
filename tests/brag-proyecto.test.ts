/** El video de «Brag» aparece en «Mis videos» como un proyecto con su video hecho. */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { PLANTILLAS_INICIALES } from "@/lib/plantillas";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-brag-proy-"));
process.env.GEEPER_DATA = dir;
process.env.GEEPER_DB = path.join(dir, "prueba.db");

let db: typeof import("@/lib/db")["db"];

beforeAll(async () => {
  execFileSync(path.join(process.cwd(), "node_modules", ".bin", "prisma"), ["db", "push"], { env: process.env, stdio: "ignore" });
  db = (await import("@/lib/db")).db;
  const base = PLANTILLAS_INICIALES[0]!;
  await db.plantilla.create({ data: { slug: base.slug, nombre: base.nombre, datos: base.datos } });
}, 60_000);

describe("guardarEnMisVideos", () => {
  it("crea el proyecto, su video y lo deja listo para mirar", async () => {
    const { guardarEnMisVideos } = await import("@/servicios/brag-proyecto");
    const salida = path.join(dir, "salida");
    fs.mkdirSync(salida);
    execFileSync(process.env.GEEPER_FFMPEG ?? "ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "color=c=orange:s=270x480:d=2", "-f", "lavfi", "-i", "sine=d=2", "-shortest", "-pix_fmt", "yuv420p", "-y", path.join(salida, "brag.mp4")]);
    const r = await guardarEnMisVideos({ salida, carpeta: "farol", forma: "vertical", pedido: "Campaña", texto: "Hola desde Farol" });
    const p = await db.proyecto.findUniqueOrThrow({ where: { id: r.id }, include: { renders: true } });
    expect(p.formato).toBe("9:16");
    expect(p.renders).toHaveLength(1);
    expect(p.renders[0]).toMatchObject({ estado: "renderizado", perfil: "shorts-9x16" });
    expect(fs.existsSync(path.join(dir, r.slug, p.renders[0]!.ruta))).toBe(true);
    expect(fs.existsSync(path.join(dir, r.slug, "geeper.json"))).toBe(true);
    // Un segundo video de la misma carpeta no choca con el primero.
    const otro = await guardarEnMisVideos({ salida, carpeta: "farol", forma: "vertical", pedido: "", texto: null });
    expect(otro.slug).not.toBe(r.slug);
  });
});
