import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resumenChequeos } from "@/components/sistema";
import { tEs } from "./ayudas/traductor-ajustes";

const leer = (r: string) => fs.readFileSync(path.join(process.cwd(), "src", "components", r), "utf8");

describe("lo pesado, en simple (F4)", () => {
  it("Sistema dice «Todo bien» o qué falta (los avisos no cuentan como falta)", () => {
    expect(resumenChequeos([{ nombre: "A", ok: true }, { nombre: "B", ok: false, aviso: true }], tEs("ajustes.sistema")).bien).toBe(true);
    const r = resumenChequeos([{ nombre: "Video", ok: false }, { nombre: "Voz", ok: false }], tEs("ajustes.sistema"));
    expect(r).toEqual({ bien: false, texto: "Faltan 2 cosas: Video, Voz." });
  });

  it("lo de pago y el retoque sólo en Modo avanzado", () => {
    expect(leer("escenas-3d.tsx")).toContain("<SoloAvanzado><DePago /></SoloAvanzado>");
    expect(leer("avatares.tsx")).toMatch(/<SoloAvanzado><button[^\n]*t\("retocar"\)[^\n]*<\/button><\/SoloAvanzado>/);
  });

  it("el editor guarda lo de cada escena y las herramientas extra bajo un resumen", () => {
    const e = leer("editor-proyecto.tsx");
    expect(e).toContain('<Plegado titulo="Más para esta escena">');
    // Las herramientas extra van cada una en su ventana del paso 3.
    for (const t of ["Efectos de sonido", "Avatar y presentador", "Más opciones"]) expect(e, t).toContain(`titulo: "${t}"`);
  });

  it("Imágenes con IA no habla de «recetas» ni de ComfyUI en la cabecera", () => {
    const w = leer("workflows.tsx");
    const cabecera = w.slice(w.indexOf("Imágenes con IA</h1>"), w.indexOf("</header>"));
    expect(cabecera).not.toMatch(/ComfyUI|[Rr]eceta|workflow/);
  });
});
