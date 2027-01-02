import { describe, expect, it } from "vitest";
import { avanceNegocio, pasosDe, siguientePaso } from "@/lib/avance-negocio";
import { Memoria, memoriaVacia } from "@/lib/memoria";
import { PerfilNegocio, perfilGenerico } from "@/lib/perfil";

const perfil = (extra: object = {}) => PerfilNegocio.parse({ nombre: "Café Luna", preset: "restaurante", enlace: "https://a.example", ...extra });

describe("avance de «Mis perfiles»", () => {
  it("vacío: lo primero es el negocio", () => {
    expect(siguientePaso(avanceNegocio(perfil({ nombre: "Mi negocio" }), memoriaVacia()))).toBe("negocio");
  });
  it("sin enlace también está completo lo básico, y a un perfil personal no le falta nada", () => {
    expect(avanceNegocio(perfil({ enlace: "-" }), memoriaVacia()).negocio).toBe(true);
    expect(siguientePaso(avanceNegocio(perfilGenerico(), memoriaVacia()))).toBeNull();
    expect(pasosDe("personal").map((p) => p.id)).not.toContain("diferencia");
  });
  it("cada paso se marca con lo suyo", () => {
    expect(siguientePaso(avanceNegocio(perfil(), memoriaVacia()))).toBe("imagen");
    const m = Memoria.parse({ voz: { suena: ["cercano"] }, diferencia: { aQuien: "familias", hago: "pan del día" } });
    const a = avanceNegocio(perfil({ logo: "marcas-web/l.png", colores: { principal: "#c2410c" } }), m);
    expect(Object.values(a).every(Boolean)).toBe(true);
    expect(siguientePaso(a)).toBeNull();
  });
});
