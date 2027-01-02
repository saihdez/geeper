import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PrimerArranque, PrimerVideo } from "@/components/primer-arranque";
import { PerfilNegocio } from "@/lib/perfil";
import { PRESETS } from "@/lib/presets";

describe("primer arranque (T1)", () => {
  const pintar = (p: Partial<Parameters<typeof PrimerArranque>[0]> = {}) => renderToStaticMarkup(createElement(PrimerArranque, { alGuardar: async () => {}, ...p }));
  const otros = { empresas: [{ id: "e", nombre: "Empresa" }] };

  it("primero pregunta para quién se crea, sin dar por hecho una empresa", () => {
    const html = pintar({ alSaltar: async () => {} });
    for (const x of ["No necesitas tener una empresa", "Un negocio o una marca", "Para mí, sin empresa", "Un grupo, una causa o un proyecto", "Saltar por ahora"]) expect(html).toContain(x);
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Falta para quién vas a crear<\/button>/);
    expect(html).not.toContain("¿Cómo se llama");
    // Lo opcional queda plegado.
    expect(html).toContain("<details");
  });

  it("a una persona no se le exige nombre ni enlace, ni se le pregunta de qué marca es", () => {
    const html = pintar({ inicial: { preset: "personal" }, accion: "Guardar", ...otros });
    expect(html).toMatch(/<button type="button" class="boton boton-primario">Guardar<\/button>/);
    expect(html).not.toMatch(/tipo de negocio|otro de tus perfiles/);
  });

  it("si tiene relación con otro perfil va en lo opcional, y arriba al agregar un producto", () => {
    const suelto = pintar({ inicial: { preset: "tienda" }, ...otros });
    expect(suelto.indexOf("otro de tus perfiles")).toBeGreaterThan(suelto.indexOf("<details"));
    const producto = pintar({ inicial: { empresa: "e" }, ...otros });
    expect(producto.indexOf("otro de tus perfiles")).toBeGreaterThan(0);
    expect(producto.indexOf("otro de tus perfiles")).toBeLessThan(producto.indexOf("<details"));
  });

  it("la portada de quien ya contó de su negocio ofrece temas listos de su preset", () => {
    const perfil = PerfilNegocio.parse({ nombre: "Luna", preset: "belleza", enlace: "wa.me/506" });
    const html = renderToStaticMarkup(createElement(PrimerVideo, { perfil }));
    for (const t of PRESETS.belleza.temas.slice(0, 4)) expect(html).toContain(encodeURIComponent(t));
    expect(html).toContain("Crear un video");
  });

  it("nadie parte con el estilo personal del dueño", () => {
    const dir = path.join(process.cwd(), "src", "components");
    for (const f of fs.readdirSync(dir)) {
      if (f.endsWith(".tsx")) expect(fs.readFileSync(path.join(dir, f), "utf8"), f).not.toContain("gta-vi-shorts");
    }
  });
});
