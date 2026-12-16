import { describe, expect, it } from "vitest";
import { base64DeRespuesta, CUADROS_COSMOS, cuadrosCosmos, cuerpoCosmos, cuerpoFlux3, errorNube, TAMANO_FLUX3 } from "@/lib/nvidia-visual";
import { modelosParaBajar } from "@/lib/bajar-modelos";
import { MODELOS_IMAGEN } from "@/lib/modelos-imagen";
import { MODELOS_PLANO } from "@/lib/wan2gp";

describe("imágenes y video por internet con NVIDIA", () => {
  it("Cosmos3 Nano: 720p con el aspecto del video, cuadros 4k+1 dentro de lo que admite, sin semilla", () => {
    expect(cuadrosCosmos(5)).toBe(121);
    expect(cuadrosCosmos(0.2)).toBe(CUADROS_COSMOS.min);
    expect(cuadrosCosmos(60)).toBe(CUADROS_COSMOS.max);
    for (const s of [1.3, 4, 7.9]) expect((cuadrosCosmos(s) - 1) % 4).toBe(0);
    expect(cuerpoCosmos({ modo: "image2video", prompt: "olas", formato: "9:16", segundos: 3 })).toEqual({ model_mode: "image2video", prompt: "olas", resolution: "720_9_16", num_frames: 73, fps: 24 });
    const img = cuerpoCosmos({ modo: "text2image", prompt: "un faro", negativo: " borroso ", formato: "16:9" });
    expect(img).toMatchObject({ model_mode: "text2image", resolution: "720_16_9", num_frames: 1, negative_prompt: "borroso" });
    expect(img).not.toHaveProperty("fps");
    expect(img).not.toHaveProperty("seed");
  });

  it("FLUX 3 Klein: tamaños múltiplos de 16, entre 512 y 1568, sin pasar de 1.062.400 píxeles", () => {
    for (const { width, height } of Object.values(TAMANO_FLUX3)) {
      for (const n of [width, height]) {
        expect(n % 16).toBe(0);
        expect(n).toBeGreaterThanOrEqual(512);
        expect(n).toBeLessThanOrEqual(1568);
      }
      expect(width * height).toBeLessThanOrEqual(1_062_400);
    }
    expect(cuerpoFlux3("x".repeat(3000), "1:1").prompt).toHaveLength(2000);
  });

  it("lee el archivo de cada respuesta y explica los errores sin jerga", () => {
    expect(base64DeRespuesta({ b64_video: "AAA" })).toEqual({ b64: "AAA", tipo: "video" });
    expect(base64DeRespuesta({ b64_image: "BBB" })).toEqual({ b64: "BBB", tipo: "imagen" });
    expect(base64DeRespuesta({ artifacts: [{ base64: "CCC", finishReason: "SUCCESS" }] })).toEqual({ b64: "CCC", tipo: "imagen" });
    expect(() => base64DeRespuesta({ artifacts: [{ finishReason: "CONTENT_FILTERED" }] })).toThrow(/filtro/);
    expect(() => base64DeRespuesta({})).toThrow(/sin la imagen/);
    expect(errorNube(401, "")).toMatch(/clave/);
    expect(errorNube(429, "")).toMatch(/uso gratis/);
    expect(errorNube(422, JSON.stringify({ error: { message: "prompt vacío" } }))).toMatch(/prompt vacío/);
  });

  it("los de internet no se bajan y no se confunden con los de Wan2GP", () => {
    expect(MODELOS_PLANO.some((m) => m.nube)).toBe(false);
    const nube = MODELOS_IMAGEN.filter((m) => m.nube).map((m) => m.id);
    expect(nube).toEqual(["flux3-nube"]);
    const tipos = modelosParaBajar().map((m) => m.modelType);
    expect(tipos.some((t) => t.startsWith("nube:"))).toBe(false);
  });
});
