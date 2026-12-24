import { describe, expect, it } from "vitest";
import { datosDeNegocio } from "@/lib/estilo-negocio";
import { iniciales, propuestasLogo } from "@/lib/logo-iniciales";
import { PerfilNegocio } from "@/lib/perfil";
import { PLANTILLAS_INICIALES } from "@/lib/plantillas";
import { revisarSvg } from "@/lib/svg";

describe("propuestas de logo", () => {
  it("usa las iniciales con peso", () => {
    expect(iniciales("Salón de Belleza Luna")).toBe("SB");
    expect(iniciales("La Soda")).toBe("S");
    expect(iniciales("<>")).toBe("?");
  });
  it("son 3 SVG que Geeper acepta, sin colar nada del nombre", () => {
    const p = propuestasLogo("<script> Pérez", "#c2410c", "#0e7490");
    expect(p).toHaveLength(3);
    for (const x of p) {
      expect(() => revisarSvg(x.svg)).not.toThrow();
      expect(x.svg).not.toContain("<script");
    }
  });
});

describe("el estilo con segundo color y letra", () => {
  const base = PLANTILLAS_INICIALES.find((p) => p.slug === "dimerso")!.datos;
  const perfil = (colores: object) => PerfilNegocio.parse({ nombre: "Luna", preset: "tienda", enlace: "x", colores });
  it("los usa si se eligieron y, si no, queda como antes", () => {
    const sin = datosDeNegocio(perfil({ principal: "#c2410c" }), base);
    expect(sin.tipografia).toEqual(base.tipografia);
    const con = datosDeNegocio(perfil({ principal: "#c2410c", secundario: "#fde047" }), base, { titulos: "Bebas Neue" });
    expect(con.colores.acento2).toBe("#fde047");
    expect(con.tipografia).toMatchObject({ titulos: "Bebas Neue", texto: base.tipografia.texto });
  });
});
