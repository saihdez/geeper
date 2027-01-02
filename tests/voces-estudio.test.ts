import { describe, expect, it } from "vitest";
import { Voz } from "@/lib/esquema";
import { usoComercial } from "@/lib/licencias";
import { VozPedida } from "@/lib/pedido-video";
import { controlesZonos, CONTROLES_VOZ, leerAjustes, ponerAjustes } from "@/lib/ajustes-voz";
import { ajustesVozEstudio, CLONADORES, leerVozEstudio, licenciaVozEstudio, MOTORES_ESTUDIO, VOCES_ZONOS, vocesDeEstudio } from "@/lib/voces-estudio";

const ref = { audio: "/v/referencia.wav", texto: "Hola, ésta es mi voz." };

describe("voces de estudio", () => {
  it("cada licencia es comercial o dice «uso personal» (y entonces el QC no la da por comercial)", () => {
    for (const m of Object.values(MOTORES_ESTUDIO)) {
      if (m.licencia.startsWith("uso personal")) expect(usoComercial(m.licencia), m.nombre).not.toBe("si");
      else expect(usoComercial(m.licencia), m.nombre).toBe("si");
    }
    expect(usoComercial(licenciaVozEstudio("zonos3:Ximena_es_F_1"))).toBe("si");
  });

  it("hay voces listas en español, y el esquema del proyecto acepta el motor", () => {
    expect(VOCES_ZONOS.es!.map((v) => v.nombre)).toEqual(["Ximena", "Rodrigo"]);
    expect(Voz.parse({ motor: "wan2gp", voz: "zonos3:Ximena_es_F_1" })).toMatchObject({ motor: "wan2gp", idioma: "es" });
    expect(VozPedida.parse({ motor: "wan2gp", voz: "qwen3:mi-voz-1a2b" }).voz).toBe("qwen3:mi-voz-1a2b");
    expect(() => VozPedida.parse({ motor: "kokoro", voz: "ef_dora" })).toThrow();
  });

  it("lee la voz y rechaza lo que no existe", () => {
    expect(leerVozEstudio("chatterbox:mi-voz-1a2b")).toEqual({ motor: "chatterbox", voz: "mi-voz-1a2b" });
    expect(() => leerVozEstudio("zonos3:Nadie")).toThrow(/no tiene/);
    expect(() => leerVozEstudio("otro:x")).toThrow(/inválida/);
    expect(() => leerVozEstudio("qwen3:../../etc")).toThrow(/inválida/);
  });

  it("ZONOS3: voz lista, idioma para leer números y fechas", () => {
    const a = ajustesVozEstudio("zonos3:Ximena_es_F_1", " Hola. ", "es", 5);
    expect(a).toMatchObject({ model_type: "zonos3_mini", prompt: "Hola.", seed: 5, audio_prompt_type: "", custom_settings: { voice: "Ximena_es_F_1", language: "es" } });
    expect(a.duration_seconds).toBe(60);
    expect(ajustesVozEstudio("zonos3:Ximena_es_F_1", "a".repeat(3000), "es", 5).duration_seconds).toBe(375);
  });

  it("los ajustes van y vuelven en el nombre, y lo que no se entiende se rechaza", () => {
    expect(ponerAjustes("Ximena_es_F_1", { edad: -2, animo: 1, ritmo: 0 })).toBe("Ximena_es_F_1~a1d-2");
    expect(leerAjustes("Ximena_es_F_1~a1d-2")).toEqual({ voz: "Ximena_es_F_1", ajustes: { animo: 1, edad: -2 } });
    for (const malo of ["X~", "X~a3", "X~z1", "X~a1a2", "X~d1a1", "X~a1~r1"]) expect(() => leerAjustes(malo), malo).toThrow(/no son válidos/);
    expect(controlesZonos({})).toBe("");
    expect(controlesZonos({ animo: 1 })).toBe("happy=1");
    // Cambiar el timbre pide la sala de estudio.
    expect(controlesZonos({ tono: -2, ritmo: -1 })).toBe("pace=-0.5, deep=2, pitch=-0.6, room=2");
  });

  it("cada estilo es una voz válida y distinta, y todo cabe en el plan", () => {
    const voces = vocesDeEstudio("es").map((v) => v.voz);
    expect(new Set(voces).size).toBe(12);
    for (const v of voces) expect(ajustesVozEstudio(`zonos3:${v}`, "Hola", "es", 1).custom_settings).toMatchObject({ voice: v.split("~")[0] });
    const todo = Object.fromEntries(CONTROLES_VOZ.map((c) => [c.id, -2]));
    expect(`zonos3:${ponerAjustes("Thaddeus_en-announcervoice_M_1", todo)}`.length).toBeLessThanOrEqual(120);
  });

  it("los que clonan llevan la muestra de la voz (y Qwen3-TTS, lo que dice la muestra)", () => {
    expect(ajustesVozEstudio("chatterbox:x", "Hola", "es", 1, ref)).toMatchObject({ model_type: "chatterbox", model_mode: "es", audio_prompt_type: "A", audio_guide: ref.audio });
    expect(ajustesVozEstudio("qwen3:x", "Hola", "es", 1, ref)).toMatchObject({ model_type: "qwen3_tts_base", model_mode: "spanish", audio_guide: ref.audio, alt_prompt: ref.texto });
    expect(() => ajustesVozEstudio("qwen3:x", "Hola", "es", 1)).toThrow(/muestra/);
    expect(CLONADORES.every((c) => MOTORES_ESTUDIO[c.motor].clona)).toBe(true);
  });
});
