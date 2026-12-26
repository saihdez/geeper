/** El porcentaje de un trabajo de varias etapas es del trabajo entero y nunca baja. */
import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { porTramos } from "../worker/ejecutores";

it("reparte cada corrida en el tramo de su etapa, sin retroceder", async () => {
  const visto: [string, number][] = [];
  const { ctx, empezar } = porTramos({ etapa: async (t: string, a = 0) => void visto.push([t, Math.round(a * 1000) / 1000]) } as never);
  await empezar("Animando la foto 1 de 2", 0.3, 0.6);
  ctx.alAvanzar({ fase: "generando", avance: 0.5, paso: 25, pasos: 50 });
  ctx.alAvanzar({ fase: "generando", avance: 1, paso: 50, pasos: 50 });
  await empezar("Animando la foto 2 de 2", 0.6, 0.9);
  ctx.alAvanzar({ fase: "generando", avance: 0, paso: 1, pasos: 50 });
  expect(visto).toEqual([["Animando la foto 1 de 2", 0.3], ["Animando la foto 1 de 2: paso 25 de 50", 0.45], ["Animando la foto 1 de 2: paso 50 de 50", 0.6], ["Animando la foto 2 de 2", 0.6], ["Animando la foto 2 de 2: paso 1 de 50", 0.6]]);
});
