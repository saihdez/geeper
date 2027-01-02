/** Cómo va una red frente a lo normal en ella. */
import { expect, it } from "vitest";
import { comparar } from "@/lib/estadisticas/referencia";

const AHORA = Date.parse("2027-01-04T12:00:00Z");
const v = (interaccion: number | null, dias = 3) => ({ interaccion, publicada: new Date(AHORA - dias * 86_400_000).toISOString() });

it("compara el video del medio con lo normal de la red", () => {
  expect(comparar("tiktok", [v(0.01), v(0.02), v(0.9)], AHORA)).toMatchObject({ tuyo: 0.02, nivel: "bajo" });
  expect(comparar("tiktok", [v(0.05), v(0.07), v(0.07), v(0.09)], AHORA)).toMatchObject({ tuyo: 0.07, nivel: "normal" });
  expect(comparar("instagram", [v(0.05), v(0.06), v(0.07)], AHORA)).toMatchObject({ nivel: "alto" });
});

it("no compara con pocos videos medidos ni en una red sin referencia", () => {
  expect(comparar("tiktok", [v(0.05), v(0.05), v(null), v(null)], AHORA)).toBeNull();
  expect(comparar("otra", [v(0.05), v(0.05), v(0.05)], AHORA)).toBeNull();
});

it("cuenta cuánto publica en las últimas cuatro semanas, también lo que aún no se midió", () => {
  expect(comparar("tiktok", [v(0.05, 1), v(0.05, 10), v(0.05, 60), v(null, 2), v(null, 5)], AHORA)?.tuyoPorSemana).toBe(1);
});
