import { describe, expect, it } from "vitest";
import { pedidoMejoraVideo, propuestaVideo } from "@/servicios/shady/mejorar-video";

describe("Mejorar con ShadyAI antes de crear", () => {
  it("encuadra el salto con la duración de las tomas elegidas", () => {
    const idea = "Un gato salta del techo a la piscina";
    for (const tomas of [1, 2, 3]) {
      const p = pedidoMejoraVideo(idea, { tipo: "clip", formato: "9:16", tomas });
      expect(p).toContain(idea);
      expect(p).toContain("9:16");
      expect(p).toContain(`${tomas * 5} segundos`);
      expect(p).toContain("trayectoria");
      expect(p).not.toContain("guionista");
    }
  });
  it("en narración usa el estilo y no impone el límite de un clip", () => {
    const p = pedidoMejoraVideo("Los arrecifes", { tipo: "narrado", formato: "16:9", estilo: "Todo en 3D" });
    expect(p).toContain("Todo en 3D");
    expect(p).toContain("guionista");
    expect(p).toContain("16:9");
    expect(p).not.toContain("segundos");
  });
  it("una propuesta nunca se convierte en un lote y no se corta a mitad", () => {
    expect(propuestaVideo("**Prompt mejorado:**\nEl gato se impulsa.\nSalta al agua.", "gato", true)).toBe("El gato se impulsa. Salta al agua.");
    expect(propuestaVideo("a".repeat(601), "gato", true)).toBe("");
    expect(propuestaVideo("<think>sin terminar", "gato", true)).toBe("");
    expect(propuestaVideo("El gato salta", "El gato salta", true)).toBe("");
  });
});
