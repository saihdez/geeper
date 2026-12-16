import { describe, expect, it } from "vitest";
import { lineasPrevia, repartirPegado, resumir, textoEnviado } from "@/components/dialogo-opinion";
import { textoEstado } from "@/components/opiniones";
import { tEs } from "./ayudas/traductor-ajustes";

describe("«Cuéntanos» en pantalla", () => {
  it("sin conexión nunca es un error", () => {
    expect(textoEnviado({ enviado: true, envioApagado: false }, tEs("opiniones"))).toMatch(/Ya nos llegó/);
    expect(textoEnviado({ enviado: false, envioApagado: false }, tEs("opiniones"))).toBe("Lo guardé. Se envía solo cuando haya conexión.");
    expect(textoEnviado({ enviado: false, envioApagado: true }, tEs("opiniones"))).toMatch(/no sale de aquí/);
  });

  it("«Ver lo que se envía» lo dice en palabras, una línea por cosa", () => {
    const lineas = lineasPrevia({
      texto: "Se quedó en ‹…›",
      contacto: "ana@ejemplo.com",
      contexto: { version: "0.1.0", plataforma: "wsl", modo: "dev", tarjeta: "RTX 5080 16 GB", pantalla: "/proyectos/[id]", trabajo: { tipo: "render.entregar", etapa: "Armando", error: "falló" } },
    }, tEs("ajustes.dialogoOpinion"));
    expect(lineas.map((l) => l.que)).toEqual(["Tu mensaje", "Cómo te avisamos (no se publica)", "Versión de Geeper", "Equipo", "Pantalla", "El fallo"]);
    expect(lineas.find((l) => l.que === "Equipo")!.valor).toBe("Windows (con Linux) · versión de desarrollo · RTX 5080 16 GB");
    expect(lineasPrevia({ texto: "", contexto: { version: "1", plataforma: "mac", modo: "escritorio" } }, tEs("ajustes.dialogoOpinion")).map((l) => l.valor)).toEqual(["(vacío)", "1", "Mac · app de escritorio"]);
  });

  it("cada estado tiene su texto", () => {
    expect(textoEstado({ estado: "pendiente" }, tEs("ajustes.opiniones")).texto).toMatch(/cuando haya conexión/);
    expect(textoEstado({ estado: "recibida" }, tEs("ajustes.opiniones")).texto).toBe("Recibido");
    expect(textoEstado({ estado: "en-lista" }, tEs("ajustes.opiniones")).texto).toBe("En la lista");
    expect(textoEstado({ estado: "hecha", version: "0.3.0" }, tEs("ajustes.opiniones")).texto).toBe("Ya está en la versión 0.3.0");
    expect(textoEstado({ estado: "descartada", motivo: "No se entendió" }, tEs("ajustes.opiniones")).texto).toBe("No se hará: No se entendió");
    expect(resumir("x".repeat(100), 10)).toHaveLength(10);
  });
});

describe("pegar un texto largo en «Cuéntanos»", () => {
  const largo = `# Mi plan para el chat\n\n${"paso ".repeat(1200)}`;

  it("si entra, no se toca", () => {
    expect(repartirPegado("", "hola", false)).toBeNull();
  });

  it("si no entra, va entero como archivo y el título queda en el cuadro", () => {
    const r = repartirPegado("", largo, false);
    expect(r?.adjunto).toEqual({ nombre: "Texto pegado.md", formato: "md", texto: largo });
    expect(r?.texto).toBe("Mi plan para el chat");
    expect(r?.cortado).toBe(false);
  });

  it("lo que ya habías escrito se queda", () => {
    expect(repartirPegado("Quiero esto", largo, false)?.texto).toBe("Quiero esto");
  });

  it("con un archivo ya puesto no lo reemplaza", () => {
    expect(repartirPegado("", largo, true)).toBeNull();
  });

  it("avisa si el archivo pasa de lo que se manda", () => {
    expect(repartirPegado("", "x".repeat(25_000), false)?.cortado).toBe(true);
  });
});
