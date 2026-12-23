import { describe, expect, it } from "vitest";
import { esDeLaFabrica } from "@/lib/fabrica";
import { usoComercial } from "@/lib/licencias";
import { ACABADO_IMAGEN, ajustesImagen, esModeloImagen, MODELOS_IMAGEN, modelosRetrato, nombreOpcionImagen } from "@/lib/modelos-imagen";
import { TAREAS_IA } from "@/lib/modelos-ia-tareas";
import { pedidosRepintar } from "@/servicios/repintar";
import { pista, validarProyecto } from "@/lib/esquema";
import { proyectoDePrueba } from "./fixtures";

describe("modelos de imagen para elegir", () => {
  it("cada licencia es comercial o dice «uso personal» (y entonces el QC no la da por comercial)", () => {
    for (const m of MODELOS_IMAGEN) {
      if (m.licencia.startsWith("uso personal")) expect(usoComercial(m.licencia), m.id).not.toBe("si");
      else expect(usoComercial(m.licencia), m.id).toBe("si");
    }
  });

  it("los ajustes: el modelo, el tamaño del formato en múltiplos de 16, la semilla y el acabado", () => {
    for (const m of MODELOS_IMAGEN) {
      const a = ajustesImagen(m.id, "a busy street market at noon.", "9:16", 7);
      expect(a).toMatchObject({ model_type: m.modelType, image_mode: 1, seed: 7, batch_size: 1 });
      const [w, h] = String(a.resolution).split("x").map(Number);
      expect(w! % 16).toBe(0);
      expect(h! % 16).toBe(0);
      expect(h!).toBeGreaterThan(w!);
      expect(a.prompt).toBe(`a busy street market at noon. ${ACABADO_IMAGEN}`);
    }
    expect(ajustesImagen("qwen2512", "x", "16:9", 1)).toMatchObject({ num_inference_steps: 8, guidance_scale: 1 });
  });

  it("el nombre avisa lo que baja si todavía no está", () => {
    const m = MODELOS_IMAGEN[0]!;
    expect(nombreOpcionImagen(m, false)).toMatch(/baja ~\d+ GB/);
    expect(nombreOpcionImagen(m, true)).not.toMatch(/baja/);
  });

  it("las imágenes del video nuevo, de una escena y el retrato se pueden elegir", () => {
    expect(TAREAS_IA["imagen-video"].tipo).toBe("imagen");
    expect(TAREAS_IA["imagen-escena"].tipo).toBe("imagen");
    expect(TAREAS_IA.retrato.tipo).toBe("imagen");
  });

  it("las de retrato: sólo las realistas, en esta PC y del más rápido al más lento", () => {
    const r = modelosRetrato();
    expect(r.length).toBeGreaterThan(0);
    for (const m of r) {
      expect(m.categoria).toBe("realistas");
      expect(m.nube).toBeUndefined();
      expect(esModeloImagen(m.id)).toBe(true);
    }
    const segundos = r.map((m) => m.segundos);
    expect(segundos).toEqual([...segundos].sort((a, b) => a - b));
  });
});

describe("volver a dibujar las escenas de MPT", () => {
  it("sólo las escenas con la imagen de MPT, con la descripción que usó MPT", () => {
    const p = proyectoDePrueba();
    for (const x of Object.values(p.assets)) x.source = "archivo";
    const a = { ...structuredClone(p.assets[pista(p, "visual").clips[0]!.asset]!), id: "clip-mpt", source: "mpt" as const, regenerar: { prompt: "a lighthouse at sunset" } };
    p.assets[a.id] = a;
    pista(p, "visual").clips[0]!.asset = a.id;
    const pedidos = pedidosRepintar(validarProyecto(p));
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0]).toMatchObject({ numero: 1, asset: a.id, prompt: "a lighthouse at sunset" });
  });

  it("una imagen redibujada sigue contando como la de la escena para animarla", () => {
    expect(esDeLaFabrica({ source: "mpt", regenerar: {} })).toBe(true);
    expect(esDeLaFabrica({ source: "wan", regenerar: { repintada: true } })).toBe(true);
    expect(esDeLaFabrica({ source: "wan", regenerar: {} })).toBe(false);
    expect(esDeLaFabrica(undefined)).toBe(false);
  });
});
