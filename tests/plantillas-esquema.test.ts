import { describe, expect, it } from "vitest";
import * as plantillas from "@/lib/plantillas";
import { DatosPlantilla } from "@/lib/plantillas-esquema";

describe("esquema de plantillas aparte", () => {
  it("plantillas.ts sigue ofreciendo el mismo esquema", () => {
    expect(plantillas.DatosPlantilla).toBe(DatosPlantilla);
  });

  it("las plantillas de fábrica pasan el esquema y reciben el color por defecto", () => {
    for (const p of plantillas.PLANTILLAS_INICIALES) {
      const d = DatosPlantilla.parse(p.datos);
      expect(d.color).toBeDefined();
      expect(d.portada).toBeDefined();
    }
  });
});
