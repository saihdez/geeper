import { expect, it, vi } from "vitest";
import { repartoBorrado } from "@/components/shady-borrar-carpeta";
import { cambiosPorRepo, elementosHistorial, type TareaLista } from "@/components/shady-historial";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

const tarea = (id: string, repo: string, extra: Partial<TareaLista> = {}): TareaLista => ({ id, repo, estado: "lista", pedido: `pedido ${id}`, creada: "2026-12-18T10:00:00.000Z", ...extra });
const publicacion = (repo: string, extra: object = {}) => ({ repo, destino: "main", base: "b", rama: "r", inicio: "i", commit: "", cantidad: 0, ...extra });

it("agrupa las tareas sin fijar por repo y quita las carpetas vacías sin nada que publicar", () => {
  const tareas = [tarea("aaaaaa1", "geeper"), tarea("aaaaaa2", "geeper"), tarea("aaaaaa3", "farol"), tarea("aaaaaa4", "viejo")];
  const elementos = elementosHistorial([], tareas, { aaaaaa2: { fijada: true } });
  const { porRepo } = cambiosPorRepo(elementos, ["geeper", "booka"], [publicacion("delfin", { commit: "abc" }), publicacion("rumbo")], tareas);
  expect(Object.fromEntries([...porRepo].map(([r, l]) => [r, l.map((e) => e.id)]))).toEqual({
    geeper: ["aaaaaa1"], delfin: [], farol: ["aaaaaa3"], viejo: ["aaaaaa4"],
  });
});

it("conserva la carpeta de un repo con tareas aunque estén todas fijadas", () => {
  const tareas = [tarea("bbbbbb1", "geeper")];
  const elementos = elementosHistorial([], tareas, { bbbbbb1: { fijada: true } });
  expect([...cambiosPorRepo(elementos, [], [], tareas).porRepo.keys()]).toEqual([]);
  expect([...cambiosPorRepo(elementos, ["geeper"], [], tareas).porRepo.keys()]).toEqual(["geeper"]);
});

it("el enlace de cada repo es el del PR publicado y, si no hay, el de una tarea", () => {
  const tareas = [tarea("cccccc1", "geeper", { urlPr: "https://pr/tarea-geeper" }), tarea("cccccc2", "farol", { urlPr: "https://pr/tarea-farol" })];
  const { enlaces } = cambiosPorRepo([], [], [publicacion("geeper", { url: "https://pr/publicado" })], tareas);
  expect(Object.fromEntries(enlaces)).toEqual({ geeper: "https://pr/publicado", farol: "https://pr/tarea-farol" });
});

it("archiva PR cerrados sin borrar su historial ni ocultar errores pendientes", () => {
  const tareas = [
    tarea("a", "booka", { pr: { numero: 322 }, estado: "integrada" }),
    tarea("b", "farol", { pr: { numero: 2181, cerradoEnGithub: true }, estado: "error" }),
    tarea("c", "booka", { pr: { numero: 326 }, estado: "error" }),
  ];
  const historial = elementosHistorial([], tareas, {});
  const { porRepo } = cambiosPorRepo(historial, ["booka", "farol"], [], tareas);
  expect(historial).toHaveLength(3);
  expect(porRepo.get("booka")?.map(t => t.id)).toEqual(["c"]);
  expect(porRepo.has("farol")).toBe(false);
});

it("borrar una carpeta deja la que trabaja y cuenta las que perderían cambios", () => {
  const lista = [
    { id: "a", tipo: "tarea" as const, estado: "trabajando" as const }, { id: "b", tipo: "tarea" as const, estado: "lista" as const },
    { id: "c", tipo: "tarea" as const, estado: "error" as const }, { id: "d", tipo: "tarea" as const, estado: "integrada" as const }, { id: "e", tipo: "charla" as const },
  ];
  const r = repartoBorrado(lista);
  expect(r.borrar.map((e) => e.id)).toEqual(["b", "c", "d", "e"]);
  expect(r).toMatchObject({ trabajando: 1, sinIntegrar: 2 });
});
