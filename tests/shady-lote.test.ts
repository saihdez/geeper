import { describe, expect, it } from "vitest";
import { columnaFlujo, flujo, mover } from "@/servicios/shady/flujo-prs";
import type { Elemento } from "@/servicios/shady/github";
import type { LotePrs, PrTarea } from "@/servicios/shady/prs";
import { CARPETAS_PC } from "@/servicios/shady/pc";

const e: Elemento = { producto: "booka", repo: "dimerso-global/booka", numero: 1, titulo: "x", pr: true, columna: "borrador", autor: "", actualizado: 0 };
const tarea = (estado: string, pr: Partial<PrTarea>) => ({ estado, pr: pr as PrTarea });

describe("el tablero de PR", () => {
  it.each([
    ["revisar", undefined],
    ["plan", tarea("lista", { fase: "plan", plan: "FALTA TERMINARLO" })],
    ["atencion", tarea("lista", { fase: "plan", plan: "NO CONVIENE INTEGRAR" })],
    ["atencion", tarea("error", { fase: "implementar" })],
    ["atencion", tarea("lista", { fase: "revisar", problema: "x" })],
    ["trabajo", tarea("trabajando", { fase: "plan" })],
    ["listo", tarea("lista", { fase: "revisar" })],
    ["listo", tarea("lista", { fase: "revisar", sinPruebas: true, problema: "x" })],
    ["integrando", tarea("lista", { fase: "integrar" })],
    ["fusionado", tarea("integrada", { fase: "integrado" })],
  ])("%s", (columna, t) => { expect(columnaFlujo(e, t, null)).toBe(columna); });

  it("la fila manda mientras trabaja", () => {
    const pr = { producto: "booka", numero: 1, modo: "integrar", con: "claude" } as const;
    const lote: LotePrs = { estado: "trabajando", actuales: [], aLaVez: 1, pendientes: [pr], resultados: [] };
    expect(columnaFlujo(e, undefined, lote)).toBe("cola");
    expect(columnaFlujo(e, undefined, { ...lote, pendientes: [], actuales: [pr] })).toBe("integrando");
    expect(columnaFlujo(e, undefined, { ...lote, estado: "detenido" })).toBe("revisar");
  });

  it("sólo se integra lo que está listo", () => {
    expect(flujo.filter((c) => mover(c, "integrando"))).toEqual(["listo"]);
    expect(mover("revisar", "plan")).toBe("planear");
    expect(mover("plan", "trabajo")).toBe("terminar");
    expect(mover("integrando", "listo")).toBe("cancelar");
    expect(mover("cola", "revisar")).toBe("quitar");
  });
});

it("«Esta PC» no puede escribir donde hay claves ni en los datos de ShadyAI", () => {
  for (const c of [".config", ".ssh", ".local", ".local/share", ".local/share/shady", ".claude"]) expect(CARPETAS_PC).not.toContain(c);
});
