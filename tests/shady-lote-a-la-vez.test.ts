/** Cuántos PR de la fila van a la vez, con tareas simuladas: sin IA, sin git y sin GitHub. */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { leerLote, type PrDeLote, type PrTarea } from "@/servicios/shady/prs";
import { lotePrs } from "../scripts/shady/lote-prs";

type Falsa = { id: string; rama: string; worktree: string; estado: string; pr: PrTarea };
let dir: string, archivo: string, abiertas: Map<number, Falsa>, memoria: boolean;
beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), "geeper-lote-")); archivo = path.join(dir, "lote.json"); abiertas = new Map(); memoria = true; });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const nueva = () => lotePrs<Falsa>({
  archivo, pausa: 0, hayMemoria: () => memoria,
  abrir: async ({ producto, numero, modo }) => {
    // Los de integrar ya están listos; los demás se están revisando.
    const t = { id: String(numero), rama: "", worktree: "", estado: modo === "integrar" ? "lista" : "trabajando", pr: { producto, numero, fase: modo === "integrar" ? "revisar" : "plan" } as PrTarea };
    abiertas.set(numero, t);
    return t;
  },
  seguir: async () => {},
  integrar: (t) => { t.pr.fase = "integrar"; },
  cerrar: async () => {},
  parar: (t) => { t.estado = "error"; },
});
const prs = (...numeros: number[]) => numeros.map((numero) => ({ producto: "farol" as const, numero }));
const terminar = (n: number) => { const t = abiertas.get(n)!; t.estado = "lista"; t.pr.fase = "revisar"; };
const van = (l: ReturnType<typeof nueva>) => l.ver()!.actuales.map((x) => x.numero).toSorted();
const espera = (que: () => void) => vi.waitFor(que, { timeout: 6000, interval: 50 });
const respiro = () => new Promise((r) => setTimeout(r, 1300));

it("lleva tantos a la vez como se elija y nunca más", async () => {
  const l = nueva();
  l.cuantos({ aLaVez: 2 });
  l.sumar({ prs: prs(1, 2, 3), modo: "terminar" });
  await espera(() => expect(van(l)).toEqual([2, 3]));
  await respiro();
  expect(van(l)).toEqual([2, 3]);
  terminar(3);
  await espera(() => expect(van(l)).toEqual([1, 2]));
  terminar(1); terminar(2);
  await espera(() => expect(l.ver()!.estado).toBe("terminado"));
  expect(l.ver()!.resultados.map((r) => r.numero).toSorted()).toEqual([1, 2, 3]);
  // La próxima fila respeta lo elegido.
  l.sumar({ prs: prs(9), modo: "terminar" });
  expect(l.ver()!.aLaVez).toBe(2);
  l.detener();
}, 20_000);

it("se puede subir con la fila en marcha, y al bajar los que van terminan", async () => {
  const l = nueva();
  l.sumar({ prs: prs(1, 2, 3), modo: "terminar" });
  await espera(() => expect(van(l)).toEqual([3]));
  l.cuantos({ aLaVez: 3 });
  await espera(() => expect(van(l)).toEqual([1, 2, 3]));
  l.cuantos({ aLaVez: 1 });
  expect(van(l)).toEqual([1, 2, 3]);
  expect(() => l.cuantos({ aLaVez: 0 })).toThrow();
  expect(() => l.cuantos({ aLaVez: 9 })).toThrow();
  l.detener();
}, 20_000);

it("en un mismo producto integra de a uno, sin frenar a los demás", async () => {
  const l = nueva();
  l.cuantos({ aLaVez: 4 });
  l.sumar({ prs: [...prs(1, 2), { producto: "booka", numero: 5 }], modo: "integrar" });
  await espera(() => expect(van(l)).toEqual([2, 5]));
  await respiro();
  expect(van(l)).toEqual([2, 5]);
  abiertas.get(2)!.pr.fase = "integrado";
  await espera(() => expect(van(l)).toEqual([1, 5]));
  l.detener();
}, 20_000);

it("sin memoria no abre otro, pero siempre deja uno trabajando", async () => {
  memoria = false;
  const l = nueva();
  l.cuantos({ aLaVez: 3 });
  l.sumar({ prs: prs(1, 2), modo: "terminar" });
  await espera(() => expect(l.ver()).toMatchObject({ sinMemoria: true, actuales: [{ numero: 2 }] }));
  memoria = true;
  await espera(() => expect(van(l)).toEqual([1, 2]));
  l.detener();
}, 20_000);

it("detener para a todos, y seguir retoma lo que iba y lo que faltaba", async () => {
  const l = nueva();
  l.cuantos({ aLaVez: 2 });
  l.sumar({ prs: prs(1, 2, 3), modo: "terminar" });
  await espera(() => expect(abiertas.size).toBe(2));
  l.detener();
  expect([...abiertas.values()].map((t) => t.estado)).toEqual(["error", "error"]);
  abiertas.clear();
  l.seguir();
  await espera(() => expect(abiertas.size).toBe(2));
  expect(l.ver()).toMatchObject({ estado: "trabajando", pendientes: [{ numero: 1 }] });
  expect(van(l)).toEqual([2, 3]);
  l.detener();
}, 20_000);

it("sigue la fila que guardó una versión anterior, que iba de a uno", async () => {
  const pr = (numero: number): PrDeLote => ({ producto: "booka", numero, modo: "terminar", con: "claude" });
  const vieja = { estado: "detenido" as const, actual: pr(339), pendientes: [pr(338)], resultados: [{ producto: "booka" as const, numero: 340, como: "listo" as const }] };
  expect(leerLote(vieja)).toMatchObject({ actuales: [{ numero: 339 }], aLaVez: 1 });
  writeFileSync(archivo, JSON.stringify(vieja));
  const l = nueva();
  l.cuantos({ aLaVez: 2 });
  l.seguir();
  await espera(() => expect(van(l)).toEqual([338, 339]));
  expect(l.ver()!.resultados).toHaveLength(1);
  expect(l.ver()).not.toHaveProperty("actual");
  l.detener();
}, 20_000);
