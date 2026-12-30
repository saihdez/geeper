/** «A buena hora»: qué hora se propone en cada red y cuándo mandan los videos de la propia cuenta. */
import { describe, expect, it } from "vitest";
import { ajustePropio, horaDelDia, MIN_PROPIOS, sugerirHora } from "@/lib/mejor-hora";

/** Lunes 4 de enero de 2027, 10:00. */
const LUNES = new Date(2027, 0, 4, 10);
const video = (hora: number, vistasPorDia: number) => ({ publicada: new Date(2026, 11, 7, hora).toISOString(), vistasPorDia });

describe("sugerirHora", () => {
  it.each(["youtube", "tiktok", "instagram", "facebook"] as const)("en %s propone de día, en el futuro y dentro de la semana", (red) => {
    for (let h = 0; h < 24 * 7; h++) {
      const ahora = new Date(2027, 0, 4, h, 40);
      const { cuando } = sugerirHora({ red, ahora });
      expect(cuando.getTime() - ahora.getTime()).toBeGreaterThanOrEqual(30 * 60_000);
      expect(cuando.getTime() - ahora.getTime()).toBeLessThan(8 * 86_400_000);
      expect(cuando.getHours()).toBeGreaterThanOrEqual(6);
    }
  });

  it("el viernes espera al fin de semana en YouTube, pero no una semana entera desde el lunes", () => {
    expect(sugerirHora({ red: "youtube", ahora: new Date(2027, 0, 8, 20) }).cuando.getDay() % 6).toBe(0);
    const desdeLunes = sugerirHora({ red: "youtube", ahora: LUNES }).cuando;
    expect(desdeLunes.getTime() - LUNES.getTime()).toBeLessThan(6 * 86_400_000);
  });

  it("no repite un día que la cuenta ya tiene ocupado, salvo que estén todos", () => {
    const libre = sugerirHora({ red: "instagram", ahora: LUNES }).cuando;
    const otra = sugerirHora({ red: "instagram", ahora: LUNES, ocupadas: [libre] }).cuando;
    expect(otra.toDateString()).not.toBe(libre.toDateString());
    const todos = Array.from({ length: 8 }, (_, i) => new Date(2027, 0, 4 + i, 12));
    expect(sugerirHora({ red: "instagram", ahora: LUNES, ocupadas: todos }).cuando).toEqual(libre);
  });

  it("dice que en TikTok la hora casi no importa, y en YouTube sí", () => {
    expect(sugerirHora({ red: "tiktok", ahora: LUNES }).porque).toBe("parejo");
    expect(sugerirHora({ red: "youtube", ahora: LUNES }).porque).toBe("general");
  });

  it("con videos medidos suficientes manda lo que le pasó a la cuenta", () => {
    const videos = [...Array.from({ length: 6 }, () => video(9, 400)), ...Array.from({ length: 6 }, () => video(18, 100))];
    const s = sugerirHora({ red: "tiktok", ahora: LUNES, propio: ajustePropio(videos) });
    expect(s.porque).toBe("tuyos");
    expect(s.cuando.getHours()).toBe(9);
  });
});

describe("ajustePropio", () => {
  it("con pocos videos, sin fecha o sin vistas no dice nada", () => {
    expect(ajustePropio(Array.from({ length: MIN_PROPIOS - 1 }, () => video(9, 10)))).toBeNull();
    expect(ajustePropio(Array.from({ length: 20 }, () => ({ publicada: null, vistasPorDia: 10 })))).toBeNull();
    expect(ajustePropio(Array.from({ length: 20 }, () => video(9, 0)))).toBeNull();
  });

  it("un solo video muy visto pesa poco", () => {
    const a = ajustePropio([video(6, 1_000_000), ...Array.from({ length: 9 }, () => video(18, 100))])!;
    expect(a.get(2)!).toBeLessThan(20);
    expect(a.get(6)).toBe(0);
  });
});

describe("horaDelDia", () => {
  it("cambia la hora de siempre sólo si se gana algo claro", () => {
    expect(horaDelDia("tiktok", 0, "19:00")).toBe("19:00");
    expect(horaDelDia("youtube", 6, "18:00")).not.toBe("18:00");
    expect(horaDelDia("linkedin", 6, "08:30")).toBe("08:30");
    expect(horaDelDia(undefined, 0, "12:00")).toBe("12:00");
  });
});
