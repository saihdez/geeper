/** «Volver a intentar» de un trabajo: un botón directo, también si usa la tarjeta de video. */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const leer = (r: string) => fs.readFileSync(path.join(process.cwd(), r), "utf8");

describe("reintentar", () => {
  it("la lista de trabajos y los avisos del editor usan BotonReintentar", () => {
    expect(leer("src/components/lista-trabajos.tsx")).toContain("<BotonReintentar usaGpu={t.usaGpu}");
    expect(leer("src/components/editor-proyecto.tsx").match(/<BotonReintentar /g)?.length).toBe(2);
  });
});
