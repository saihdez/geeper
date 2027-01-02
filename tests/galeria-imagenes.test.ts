import { expect, it } from "vitest";
import { galeriaImagenes } from "@/components/galeria-imagenes";
import type { CorridaV } from "@/components/workflows";

const imagen = { token: "m", pedido: "Conejos", ancho: null, alto: null, creado: "2026-05-01", trabajo: "t", negocioId: "d" };
const receta: CorridaV = { id: "r", titulo: "Gato", workflow: "z", creada: "2026-06-01", estado: "hecha", salidas: [{ archivo: "gato.png", tipo: "imagen" }], trabajo: null };

it("mezcla ambas fuentes por fecha, respeta la marca y sustituye el progreso por su resultado", () => {
  const entradas = galeriaImagenes({ listo: true, imagenes: [imagen], trabajos: [] }, ["t", "nuevo"], {
    corridas: [{ ...receta, id: "a", creada: "2026-04-01" }, receta], trabajos: [],
  });
  expect(entradas.map(e => e.clave)).toEqual(["trabajo:nuevo", "workflows:r", "medio:m", "workflows:a"]);
  expect(entradas[2]?.negocioId).toBe("d");
});

it("conserva errores y trabajos activos sin mostrar preparaciones abandonadas si falla la otra fuente", () => {
  const preparada = { ...receta, estado: "preparada" as const };
  const entradas = galeriaImagenes(null, [], {
    corridas: [preparada, { ...preparada, id: "b" }, { ...receta, id: "c", estado: "fallida" }],
    trabajos: [{ id: "t", estado: "corriendo", etapa: "", progreso: 0.2, corrida: "b", workflow: "z" }],
  });
  expect(entradas.map(e => e.clave)).toEqual(["workflows:b", "workflows:c"]);
});
