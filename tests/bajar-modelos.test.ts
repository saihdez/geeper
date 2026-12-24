import { describe, expect, it } from "vitest";
import { leerResultadoBajada, modelosParaBajar } from "@/servicios/bajar-modelos";
import { ajustesHablar } from "@/lib/presentador";
import { ajustesVozEstudio, clonadoresPara } from "@/lib/voces-estudio";

describe("bajar modelos", () => {
  it("lista cada modelo una sola vez, con los nuevos de imagen, voz, video y avatar", () => {
    const tipos = modelosParaBajar().map((m) => m.modelType);
    expect(new Set(tipos).size).toBe(tipos.length);
    for (const t of ["krea2_turbo", "flux3_klein", "index_tts25", "fish_drama3", "ltx2_25_22B_distilled_nvfp4", "longcat_avatar_v1_6", "infinitetalk", "z_image"]) expect(tipos).toContain(t);
  });

  it("la LoRA rápida de Qwen Image 2512 se baja con su modelo", () => {
    expect(modelosParaBajar().find((m) => m.modelType === "qwen_image_2512_20B")?.loras?.[0]).toMatch(/Lightning/);
  });

  it("lee la salida del script", () => {
    expect(leerResultadoBajada("Loading…\nBAJADO krea2_turbo\n")).toEqual({ ok: true });
    expect(leerResultadoBajada("BAJADO x\nFALLO lora http://a: 404")).toEqual({ ok: false, motivo: "404" });
    expect(leerResultadoBajada("Traceback…").ok).toBe(false);
  });
});

describe("voces y avatar nuevos", () => {
  const ref = { audio: "/r.wav", texto: "Hola." };
  it("IndexTTS 2.5 sólo se ofrece en español e inglés", () => {
    expect(clonadoresPara("es").map((c) => c.motor)).toContain("indextts");
    expect(clonadoresPara("fr").map((c) => c.motor)).not.toContain("indextts");
    expect(() => ajustesVozEstudio("indextts:sofia", "Bonjour", "fr", 1, ref)).toThrow(/español o inglés/);
  });

  it("cada clonador recibe el idioma y la muestra como los pide Wan2GP", () => {
    expect(ajustesVozEstudio("indextts:sofia", "Hola", "es", 1, ref)).toMatchObject({ model_type: "index_tts25", model_mode: "ES", audio_guide: "/r.wav", audio_prompt_type: "A" });
    expect(ajustesVozEstudio("fish:sofia", "Hola", "es", 1, ref)).toMatchObject({ model_type: "fish_drama3", alt_prompt: "Hola." });
    expect(ajustesVozEstudio("omnivoice:sofia", "Hola", "es", 1, ref)).toMatchObject({ model_mode: "spanish", alt_prompt: "Hola." });
    expect(ajustesVozEstudio("moss:sofia", "Hola", "es", 1, ref)).toMatchObject({ model_type: "moss_tts_v1_5", alt_prompt: "Spanish" });
  });

  it("la calidad «natural» del presentador usa LongCat Avatar sin el acelerador de InfiniteTalk", () => {
    const a = ajustesHablar({ prompt: "habla", resolucion: "480x832", cuadros: 93 } as never, "/c.png", "/v.wav", "natural", 3);
    expect(a).toMatchObject({ model_type: "longcat_avatar_v1_6", video_prompt_type: "KI", num_inference_steps: 8, seed: 3 });
    expect(a.activated_loras).toBeUndefined();
  });
});
