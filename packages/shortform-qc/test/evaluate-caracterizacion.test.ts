import { describe, expect, it } from "vitest";
import { evaluate, type Expectations, type Measurements } from "../src/index.js";

const video = {
  width: 1080, height: 1920, frameRate: "30/1", duration: 10,
  colorSpace: "bt709", colorTransfer: "bt709", colorPrimaries: "bt709", colorRange: "tv", pixFmt: "yuv420p",
};

const casos: Record<string, [Measurements, Expectations]> = {
  vacio: [{}, {}],
  limpio: [
    { loudness: { integrated: -14, truePeak: -1.5, lra: 5 }, video, audioDuration: 10.01, frameCount: 300, duplicateRatio: 0.01, freezes: [] },
    { format: "9:16", duration: 10 },
  ],
  malo: [
    { loudness: { integrated: -8, truePeak: 0.5, lra: 5 }, video: { ...video, width: 720, colorSpace: undefined, frameRate: "24000/1001" }, audioDuration: 11, frameCount: 250, duplicateRatio: 0.4, freezes: [{ start: 1, duration: 5 }] },
    { format: "9:16", duration: 10, expectedDuplicates: 0.05 },
  ],
  "sin-color-ni-duracion": [{ video }, { requireRec709: false, width: 1080, height: 1920, fps: 25 }],
  "solo-freezes": [{ freezes: [{ start: 0, duration: 0.1 }] }, {}],
  "duracion-sin-audio-ni-frames": [{ video }, { duration: 10.5 }],
  subtitulos: [
    {},
    { subtitles: [{ start: 0, end: 1, text: "una línea larguísima que no cabe en la pantalla de nadie, de verdad que no" }, { start: 1, end: 3, text: "hola" }] },
  ],
  "subtitulos-solo-aviso": [
    {},
    { subtitleSpeedWarnOnly: true, subtitles: [{ start: 0, end: 0.5, text: "muy rápido para leerlo bien" }, { start: 1, end: 3, text: "hola" }] },
  ],
  "zona-segura": [
    {},
    { format: "9:16", platforms: ["tiktok"], boxes: [{ name: "logo", x: 0, y: 0, w: 100, h: 100 }, { name: "texto", x: 200, y: 600, w: 300, h: 100 }] },
  ],
  licencias: [
    {},
    { assets: [{ name: "a", license: "CC0" }, { name: "b", license: "CC-BY-NC-4.0" }, { name: "c", license: "desconocida" }] },
  ],
  "licencias-comercial": [
    {},
    { commercial: true, assets: [{ name: "a", license: "CC0" }, { name: "b", license: "CC-BY-NC-4.0" }] },
  ],
};

describe("evaluate: caracterización", () => {
  for (const [nombre, [m, e]] of Object.entries(casos)) {
    it(nombre, () => {
      const r = evaluate(m, e, "x.mp4");
      expect({ ...r, measuredAt: "-" }).toMatchSnapshot();
    });
  }
});
