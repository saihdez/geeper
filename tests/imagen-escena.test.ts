import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

// Antes de importar rutas.ts: Wan2GP falso (node hace de «python»).
vi.hoisted(() => {
  const tmp = `${process.env.TMPDIR || process.env.TEMP || "/tmp"}/geeper-imagen-escena-${process.pid}`;
  process.env.GEEPER_WAN2GP = `${process.cwd()}/tests/fixtures-wan2gp`;
  process.env.GEEPER_WAN2GP_PYTHON = process.execPath;
  process.env.GEEPER_DATA = `${tmp}/datos`;
});

import { LICENCIA_RETOQUE, LICENCIA_RETRATO, MODELO_RETOQUE, MODELO_RETRATO } from "@/lib/avatares";
import type { Asset } from "@/lib/esquema";
import { ajustesImagenEscena, PedidoImagenEscena, ponerImagen, probarImagenEscena, RESOLUCION_IMAGEN } from "@/servicios/imagen-escena";
import { usoComercial } from "@/lib/licencias";
import { proyectoDePrueba } from "./fixtures";

const asset: Asset = { id: "img-nueva", tipo: "imagen", ruta: "assets/img-nueva.png", hash: "b".repeat(64), source: "wan", licencia: LICENCIA_RETRATO, ancho: 896, alto: 1600, regenerar: {} };

describe("imagen de una escena con IA", () => {
  it("crear: Z-Image del tamaño del video, sin letras", () => {
    const a = ajustesImagenEscena({ modo: "crear", texto: "un faro al atardecer", semilla: 3 }, "16:9");
    expect(a).toMatchObject({ model_type: MODELO_RETRATO, image_mode: 1, resolution: RESOLUCION_IMAGEN["16:9"], batch_size: 1, seed: 3 });
    expect(a.prompt).toMatch(/^un faro al atardecer\. .*sin texto/);
  });

  it("retocar: Qwen Edit con la imagen de la escena y el acelerador de 4 pasos", () => {
    const a = ajustesImagenEscena({ modo: "retocar", texto: "que sea de noche", semilla: 5 }, "9:16", "/p/escena.png");
    expect(a).toMatchObject({ model_type: MODELO_RETOQUE, image_refs: ["/p/escena.png"], video_prompt_type: "KI", num_inference_steps: 4, resolution: "896x1600" });
    expect(a.prompt).toMatch(/^que sea de noche\. Mantén igual/);
    expect(() => ajustesImagenEscena({ modo: "retocar", texto: "que sea de noche" }, "9:16")).toThrow(/Falta la imagen/);
  });

  it("los tamaños son múltiplos de 16", () => {
    for (const r of Object.values(RESOLUCION_IMAGEN)) for (const n of r.split("x").map(Number)) expect(n % 16).toBe(0);
  });

  it("valida el pedido", () => {
    expect(PedidoImagenEscena.safeParse({ modo: "crear", texto: "ok!" }).success).toBe(true);
    expect(PedidoImagenEscena.safeParse({ modo: "crear", texto: "no" }).success).toBe(false);
    expect(PedidoImagenEscena.safeParse({ modo: "otro", texto: "algo largo" }).success).toBe(false);
  });

  it("pone la imagen en la escena y no pisa un cambio hecho mientras se dibujaba", () => {
    const p = proyectoDePrueba();
    const nuevo = ponerImagen(p, "e02", 2, asset, "clip-02");
    expect(nuevo.pistas.find((x) => x.id === "visual")!.clips[1]!.asset).toBe("img-nueva");
    expect(nuevo.assets["clip-02"]).toBeUndefined();
    expect(() => ponerImagen(p, "e02", 2, asset, "otra-cosa")).toThrow(/cambiaste la imagen de la escena 2/);
    expect(() => ponerImagen(p, "e09", 9, asset, "clip-02")).toThrow(/se quitó la escena 9/);
  });

  it("sus licencias permiten fines comerciales", () => {
    expect(usoComercial(LICENCIA_RETRATO)).toBe("si");
    expect(usoComercial(LICENCIA_RETOQUE)).toBe("si");
  });

  it("--dry-run valida sin generar", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-imagen-escena-"));
    expect((await probarImagenEscena(dir, proyectoDePrueba(), "1", { modo: "crear", texto: "un faro", semilla: 1 })).ok).toBe(true);
    await fs.rm(dir, { recursive: true, force: true });
  });
});
