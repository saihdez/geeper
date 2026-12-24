import { describe, expect, it } from "vitest";
import { avanceDeRegistro, errorDeHistorial, historialTerminado } from "@/lib/workflows";

type Msgs = [string, { exception_message?: string }][];

describe("errorDeHistorial", () => {
  it("no falla sin error", () => {
    expect(errorDeHistorial(undefined)).toBeNull();
    expect(errorDeHistorial({ status: { status_str: "success" } })).toBeNull();
  });
  it("memoria agotada", () => {
    const e = { status: { status_str: "error", messages: [["execution_error", { exception_message: "CUDA out of memory" }]] as Msgs } };
    expect(errorDeHistorial(e)).toBe("La tarjeta de video se quedó sin memoria con este workflow.");
  });
  it("última línea del error", () => {
    const e = { status: { status_str: "error", messages: [["execution_error", { exception_message: "a\nb\nboom \n" }]] as Msgs } };
    expect(errorDeHistorial(e)).toBe("ComfyUI falló: boom");
    expect(errorDeHistorial({ status: { status_str: "error" } })).toBe("ComfyUI falló: error");
  });
});

describe("historialTerminado", () => {
  it("éxito u outputs", () => {
    expect(historialTerminado(undefined)).toBe(false);
    expect(historialTerminado({ status: { status_str: "success" } })).toBe(true);
    expect(historialTerminado({ outputs: {} } as never)).toBe(true);
    expect(historialTerminado({ status: { status_str: "running" } })).toBe(false);
  });
});

describe("avanceDeRegistro", () => {
  it("paso de muestreo, sin repetir", () => {
    const l = " 50%|#####     | 10/20 [00:10<00:10]";
    const a = avanceDeRegistro(l, "");
    expect(a?.etapa).toBe("Generando: paso 10 de 20");
    expect(a?.avance).toBeCloseTo(0.675);
    expect(avanceDeRegistro(l, "Generando: paso 10 de 20")).toBeNull();
  });
  it("carga del modelo, una vez", () => {
    expect(avanceDeRegistro("Requested to load X", "")).toEqual({ etapa: "Cargando el modelo", avance: 0.38 });
    expect(avanceDeRegistro("loaded completely", "Cargando el modelo")).toBeNull();
    expect(avanceDeRegistro("nada", "")).toBeNull();
  });
});
