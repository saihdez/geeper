/** Guardar en «Tus voces» una voz de estudio ajustada: pide haberla escuchado y su muestra queda de referencia. */
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { listarGuardadas, leerVoz } from "@/lib/voces";
import { guardarVozEstudio, rutaMuestraEstudio } from "@/lib/voces-estudio";

const antes = process.env.GEEPER_DATA;
beforeAll(async () => { process.env.GEEPER_DATA = await mkdtemp(path.join(os.tmpdir(), "geeper-voz-estudio-")); });
afterAll(async () => {
  await rm(process.env.GEEPER_DATA!, { recursive: true, force: true });
  if (antes === undefined) delete process.env.GEEPER_DATA;
  else process.env.GEEPER_DATA = antes;
});

it("guarda la voz con sus ajustes sólo después de escucharla", async () => {
  const voz = "zonos3:Ximena_es_F_1~a1r-1";
  await expect(guardarVozEstudio(voz, "Narradora")).rejects.toThrow("Escucha la voz antes");
  await expect(guardarVozEstudio("qwen3:mi-voz", "Otra")).rejects.toThrow("no se puede ajustar");
  const muestra = rutaMuestraEstudio(voz, "es");
  await mkdir(path.dirname(muestra), { recursive: true });
  await writeFile(muestra, "audio");
  const { id } = await guardarVozEstudio(voz, " Narradora ");
  expect(await listarGuardadas()).toMatchObject([{ id, nombre: "Narradora", estudio: voz }]);
  expect(await readFile((await leerVoz(id)).referencia, "utf8")).toBe("audio");
});
