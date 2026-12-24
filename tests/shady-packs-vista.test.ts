import { expect, it } from "vitest";
import { vistaPacks } from "@/components/shady-packs";
import type { EstadoPacks, SkillPack } from "@/servicios/shady/packs";

const skill = (nombre: string, extra: Partial<SkillPack> = {}) =>
  ({ nombre, resumen: "", descripcion: `hace ${nombre}`, de: [], origen: "repo", elegida: false, categoria: "video", ...extra }) as SkillPack;

const estado: EstadoPacks = {
  skills: [
    skill("cortar", { de: ["claude"] }),
    skill("subtitular"),
    skill("ajena", { origen: null }),
    skill("probar", { categoria: "pruebas", elegida: true }),
  ],
  conectores: [{ nombre: "drive", de: ["claude"] }, { nombre: "slack", de: [] }],
};
const base = { filtro: "todos" as const, buscar: "", grupo: "video" as const, elegidos: [] as string[] };

it("explorando muestra sólo el pack abierto y cuenta lo instalado por pack", () => {
  const v = vistaPacks(estado, base);
  expect(v.explorando).toBe(true);
  expect(v.visibles.map((s) => s.nombre)).toEqual(["cortar", "subtitular", "ajena"]);
  expect(v.grupos.map(({ g, n, lista }) => [g, n, lista.length])).toEqual([["video", 1, 3], ["pruebas", 1, 1]]);
  expect(v.disponibles).toEqual(["cortar", "subtitular"]);
  expect([v.completo, v.parcial, v.instalar]).toEqual([false, true, false]);
});

it("buscar recorre todos los packs y respeta los filtros", () => {
  expect(vistaPacks(estado, { ...base, buscar: "PROB" }).visibles.map((s) => s.nombre)).toEqual(["probar"]);
  expect(vistaPacks(estado, { ...base, filtro: "instalados" }).visibles.map((s) => s.nombre)).toEqual(["cortar", "probar"]);
  const marcado = vistaPacks(estado, { ...base, filtro: "seleccion", elegidos: ["subtitular"] });
  expect(marcado.visibles.map((s) => s.nombre)).toEqual(["subtitular"]);
  expect(marcado.instalar).toBe(true);
  const conectores = vistaPacks(estado, { ...base, filtro: "conectores", buscar: "dri" });
  expect(conectores.visibles).toEqual([]);
  expect(conectores.conectores.map((c) => c.nombre)).toEqual(["drive"]);
});

it("sin datos todavía no hay nada que mostrar", () => {
  const v = vistaPacks(undefined, base);
  expect([v.visibles, v.grupos, v.conectores, v.instalados]).toEqual([[], [], [], []]);
  expect(v.completo).toBe(true);
});
