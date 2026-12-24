/** Fija cómo aHallazgo traduce cada diagnóstico de Archify. */
import { describe, expect, it } from "vitest";
import { aHallazgo } from "@/servicios/shady/mapas";

const casos: Record<string, unknown>[] = [
  {},
  { code: "coupling/import-cycle", severity: "warning", subject: { files: ["a.ts", "b.ts"] }, evidence: {} },
  { code: "coupling/import-cycle", severity: "error", id: "X", subject: { file: "a.ts" }, evidence: { path: ["a.ts", "b.ts", "a.ts"] } },
  { code: "coupling/cycle", severity: "warning", subject: { modules: ["src-app", "src-lib"] } },
  { code: "coupling/cycle", subject: {} },
  { code: "complexity/function", severity: "warning", message: "m", subject: { file: "f.ts", line: 10, function: "g" }, evidence: { complexity: 40, length: 90, fanIn: 3, fanOut: 2 } },
  { code: "complexity/function", severity: "raro", subject: { file: "f.ts", line: 0 }, evidence: { complexity: Number.NaN, loc: 12 } },
  { code: "coupling/concentration", severity: "warning", subject: { module: "src-lib" }, evidence: { reach: { dependents: 12, dependencies: 0 } } },
  { code: "coupling/concentration", severity: "info", subject: { file: "grande.ts" }, evidence: { loc: 900 } },
  { code: "coupling/hub", subject: { module: "src-components-anuncios" } },
  { code: "coupling/internal-leak", subject: { file: "x.ts", line: "5" } },
  { code: "otra/cosa", subject: { file: "y.ts" } },
];

describe("aHallazgo", () => {
  it("traduce cada tipo de diagnóstico igual que hoy", () => {
    expect(casos.map((c) => aHallazgo(c as never))).toMatchSnapshot();
  });
});
