import { describe, expect, it } from "vitest";
import { lineasPrevia, resumir, textoEnviado } from "@/components/dialogo-opinion";
import { textoEstado } from "@/components/opiniones";

describe("«Cuéntanos» en pantalla", () => {
  it("sin conexión nunca es un error", () => {
    expect(textoEnviado({ enviado: true, envioApagado: false })).toMatch(/Ya nos llegó/);
    expect(textoEnviado({ enviado: false, envioApagado: false })).toBe("Lo guardé. Se envía solo cuando haya conexión.");
    expect(textoEnviado({ enviado: false, envioApagado: true })).toMatch(/no sale de aquí/);
  });

  it("«Ver lo que se envía» lo dice en palabras, una línea por cosa", () => {
    const lineas = lineasPrevia({
      texto: "Se quedó en ‹…›",
      contacto: "ana@ejemplo.com",
      contexto: { version: "0.1.0", plataforma: "wsl", modo: "dev", tarjeta: "RTX 5080 16 GB", pantalla: "/proyectos/[id]", trabajo: { tipo: "render.entregar", etapa: "Armando", error: "falló" } },
    });
    expect(lineas.map((l) => l.que)).toEqual(["Tu mensaje", "Cómo te avisamos (no se publica)", "Versión de Geeper", "Equipo", "Pantalla", "El fallo"]);
    expect(lineas.find((l) => l.que === "Equipo")!.valor).toBe("Windows (con Linux) · versión de desarrollo · RTX 5080 16 GB");
    expect(lineasPrevia({ texto: "", contexto: { version: "1", plataforma: "mac", modo: "escritorio" } }).map((l) => l.valor)).toEqual(["(vacío)", "1", "Mac · app de escritorio"]);
  });

  it("cada estado tiene su texto", () => {
    expect(textoEstado({ estado: "pendiente" }).texto).toMatch(/cuando haya conexión/);
    expect(textoEstado({ estado: "recibida" }).texto).toBe("Recibido");
    expect(textoEstado({ estado: "en-lista" }).texto).toBe("En la lista");
    expect(textoEstado({ estado: "hecha", version: "0.3.0" }).texto).toBe("Ya está en la versión 0.3.0");
    expect(textoEstado({ estado: "descartada", motivo: "No se entendió" }).texto).toBe("No se hará: No se entendió");
    expect(resumir("x".repeat(100), 10)).toHaveLength(10);
  });
});
