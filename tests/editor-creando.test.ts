/** UX-29: tras crear, la página dice si se está haciendo (y cuánto tarda) o si falló, sin jerga. */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { estadoCreacion, textoFalloCreacion } from "@/components/editor-estado";
import { teEditor, textoEs } from "./ayudas/editor-t";

const te = teEditor();
const editor = fs.readFileSync(path.join(process.cwd(), "src", "components", "editor-proyecto.tsx"), "utf8");

describe("mientras se crea el proyecto (UX-29)", () => {
  it("un trabajo en marcha: en curso", () => {
    expect(estadoCreacion([{ id: "a", tipo: "mpt.generar", estado: "corriendo" }]).fase).toBe("en-curso");
  });
  it("el último falló o se cortó: fallo (antes decía que «se está generando»)", () => {
    for (const estado of ["fallido", "interrumpido", "cancelado"]) {
      const c = estadoCreacion([{ id: "a", tipo: "mpt.generar", estado }]);
      expect(c.fase).toBe("fallo");
      expect(c.trabajo?.id).toBe("a");
    }
  });
  it("sin trabajos: esperando", () => expect(estadoCreacion([]).fase).toBe("esperando"));
  it("los textos no hablan de geeper.json y ofrecen volver a intentar", () => {
    expect(editor).not.toContain("Todavía no hay geeper.json");
    expect(textoEs("editor.editorProyecto.haciendoTu", { ahora: "" })).toContain("Tarda unos minutos; puedes cerrar esta página y volver.");
    expect(textoFalloCreacion(te, { estado: "fallido" })).toContain("No se pudo hacer el video.");
    expect(editor).toContain("{textoFalloCreacion(te, c.trabajo)}");
    expect(editor).toContain('{ accion: "relanzar" }');
  });
  it("si lo canceló la persona, no dice «no se pudo»", () => {
    expect(textoFalloCreacion(te, { estado: "cancelado" })).toBe("Cancelaste la creación del video. Puedes volver a pedirlo cuando quieras.");
    expect(textoFalloCreacion(te, { estado: "interrumpido" })).toMatch(/^No se pudo hacer el video/);
  });
});

describe("creación en pausa", () => {
  it("si lo que crea el video quedó en pausa, se dice eso (no «se está haciendo» ni «no se pudo»)", () => {
    const c = estadoCreacion([{ id: "a", tipo: "mpt.generar", estado: "pausado" }]);
    expect(c.fase).toBe("pausa");
    expect(c.trabajo?.id).toBe("a");
  });
});
