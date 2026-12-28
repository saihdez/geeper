import { describe, expect, it } from "vitest";
import { emocionPorSegundo, pistaDeHabla } from "@/lib/habla-fuente";
import { elegirVentanas, puntuar } from "@/lib/momentos";

describe("subtítulos que ya trae el video", () => {
  it("prefiere los escritos en el idioma hablado y nunca una traducción", () => {
    expect(pistaDeHabla({ language: "es", subtitles: { en: [], "es-419": [] }, automatic_captions: { "es-orig": [] } })).toEqual({ idioma: "es-419", automatica: false });
    expect(pistaDeHabla({ language: "es", subtitles: { en: [] }, automatic_captions: { "es-orig": [], fr: [] } })).toEqual({ idioma: "es-orig", automatica: true });
    expect(pistaDeHabla({ language: null, subtitles: { live_chat: [] }, automatic_captions: { "en-orig": [] } })).toEqual({ idioma: "en-orig", automatica: true });
    expect(pistaDeHabla({ language: "pt", subtitles: { en: [] }, automatic_captions: {} })).toBeNull();
    expect(pistaDeHabla({})).toBeNull();
  });

  it("cuenta emoción y risas en el segundo en que se dicen", () => {
    const json = JSON.stringify({ events: [
      { tStartMs: 2000, segs: [{ utf8: "bueno " }, { utf8: "no puede ser", tOffsetMs: 3000 }] },
      { tStartMs: 8000, segs: [{ utf8: "[Risas]" }] },
      { tStartMs: 9000 },
      { tStartMs: 99_000, segs: [{ utf8: "madre mía" }] },
    ] });
    const e = emocionPorSegundo(json, 12);
    expect(e[5]).toBe(1);
    expect(e[8]).toBe(3);
    expect(e.reduce((a, b) => a + b, 0)).toBe(4);
  });

  it("un tramo con reacciones gana aunque el volumen sea parejo, y sin subtítulos nada cambia", () => {
    const db = Array.from({ length: 300 }, () => -30);
    const habla = db.map((_, i) => (i >= 200 && i < 206 ? 2 : 0));
    const [c] = elegirVentanas(puntuar({ db, habla }), 300, { top: 1, min: 15, max: 40 });
    expect(c!.pico).toBeGreaterThan(190);
    expect(c!.pico).toBeLessThan(215);
    expect(c!.motivos).toContain("emoción en lo que dicen");
    expect(puntuar({ db }).habla.every((x) => x === 0)).toBe(true);
  });
});
