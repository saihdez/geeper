import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PrimerArranque, PrimerVideo } from "@/components/primer-arranque";
import { PerfilNegocio } from "@/lib/perfil";
import { PRESETS } from "@/lib/presets";

describe("primer arranque (T1)", () => {
  it("pide tres datos, deja el botón apagado y dice cuál falta", () => {
    const html = renderToStaticMarkup(createElement(PrimerArranque, { alGuardar: async () => {}, alSaltar: async () => {} }));
    expect(html).toContain("1. ¿Cómo se llama tu negocio?");
    expect(html).toContain("2. ¿Qué tipo de negocio es?");
    expect(html).toContain("3. ¿Cuál es tu enlace o WhatsApp?");
    expect(html).toMatch(/<button[^>]*disabled[^>]*>Falta el nombre de tu negocio<\/button>/);
    expect(html).toContain("Falta: el nombre de tu negocio, el tipo de negocio y tu enlace o WhatsApp");
    expect(html).toContain("Saltar por ahora");
    // Lo opcional queda plegado.
    expect(html).toContain("<details");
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
