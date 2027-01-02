import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { borrarVoz, editarVoz, listarGuardadas } from "@/lib/voces";

let dir: string;
const previo = process.env.GEEPER_DATA;

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-voces-"));
  process.env.GEEPER_DATA = dir;
  const v = path.join(dir, "voces", "sofia-1a2b");
  await fs.mkdir(v, { recursive: true });
  await fs.writeFile(path.join(v, "referencia.wav"), "");
  await fs.writeFile(path.join(v, "voz.json"), JSON.stringify({ id: "sofia-1a2b", nombre: "Sofía", descripcion: "cálida", texto: "hola", creada: "2026-12-01T00:00:00Z", licencia: "x" }));
});
afterEach(async () => {
  process.env.GEEPER_DATA = previo;
  await fs.rm(dir, { recursive: true, force: true });
});

describe("editar y quitar voces de la biblioteca", () => {
  it("cambia el nombre y la descripción sin tocar el sonido", async () => {
    const v = await editarVoz("sofia-1a2b", { nombre: "  Sofi  ", descripcion: "para tutoriales" });
    expect(v).toMatchObject({ nombre: "Sofi", descripcion: "para tutoriales", texto: "hola" });
    expect((await listarGuardadas())[0]?.nombre).toBe("Sofi");
  });

  it("no acepta un nombre vacío", async () => {
    await expect(editarVoz("sofia-1a2b", { nombre: " " })).rejects.toThrow();
  });

  it("quitar la mueve a la papelera y deja de listarse", async () => {
    await borrarVoz("sofia-1a2b");
    expect(await listarGuardadas()).toEqual([]);
    expect((await fs.readdir(path.join(dir, "voces", "_papelera")))[0]).toMatch(/^sofia-1a2b-\d+$/);
    await expect(borrarVoz("sofia-1a2b")).rejects.toThrow(/ya no está/);
  });
});
