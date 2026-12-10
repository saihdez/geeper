import { describe, expect, it } from "vitest";
import { datosDeNegocio } from "@/lib/estilo-negocio";
import { PerfilNegocio, perfilGenerico } from "@/lib/perfil";
import { PLANTILLAS_INICIALES } from "@/lib/plantillas";
import { ESTILO_INICIAL, ESTILO_NEGOCIO, valoresPara } from "@/lib/presets";

const base = PLANTILLAS_INICIALES.find((p) => p.slug === ESTILO_INICIAL)!.datos;
const perfil = (extra: object = {}) => PerfilNegocio.parse({ nombre: "Café Luna", preset: "restaurante", enlace: "https://cafeluna.example", ...extra });

describe("estilo del negocio", () => {
  it("lleva el nombre, el color, la voz elegida y música libre", () => {
    const d = datosDeNegocio(perfil({ colores: { principal: "#c2410c" }, voz: "em_alex" }), base);
    expect(d.marca.texto).toBe("Café Luna");
    expect(d.tarjetaFinal.titulo).toBe("Café Luna");
    expect(d.colores.acento1).toBe("#c2410c");
    expect(d.voz.voz).toBe("kokoro:em_alex");
    expect(d.mpt.voice_name).toBe("kokoro:em_alex");
    expect(d.musica.carpeta).toBe("libre:upbeat");
  });

  it("en otro idioma no deja una voz en español", () => {
    const d = datosDeNegocio(perfil({ idioma: "en" }), base);
    expect(d.voz).toMatchObject({ voz: "kokoro:af_heart", idioma: "en" });
    expect(d.mpt.video_language).toBe("en-US");
  });

  it("es el que viene puesto, salvo con «Saltar por ahora»", () => {
    expect(valoresPara(perfil(), "nuevo-video").estilo).toBe(ESTILO_NEGOCIO);
    expect(valoresPara(perfil(), "clips").estilo).toBe(ESTILO_NEGOCIO);
    expect(valoresPara(perfilGenerico(), "nuevo-video").estilo).toBe(ESTILO_INICIAL);
  });
});
