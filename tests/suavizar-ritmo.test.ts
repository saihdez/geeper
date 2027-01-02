import { expect, it } from "vitest";
import { intervalos, MAX_CPS, suavizarRitmo } from "@/lib/linea";
import { agrupar, type Ficha } from "@/lib/subtitulos";

const ritmo = (gs: Ficha[][], fin: number) => {
  const iv = intervalos(gs.map((g) => ({ inicio: g[0]!.inicio, fin: g.at(-1)!.fin })), fin);
  return Math.max(...gs.map((g, i) => g.map((f) => f.texto).join(" ").length / (iv[i]!.fin - iv[i]!.ini)));
};
const frase: [string, number, number][] = [
  ["Por", 19.79, 20], ["eso", 20, 20.26], ["el", 20.26, 20.43], ["café", 20.43, 20.77], ["recién", 20.77, 21.28], ["hecho", 21.28, 21.61], ["huele", 21.94, 22.13], ["tan", 22.13, 22.35], ["bien:", 22.4, 23.04],
  ["es", 23.04, 23.09], ["un", 23.2, 23.28], ["instante", 23.28, 23.76], ["de", 23.76, 23.81], ["pura", 23.89, 24.12], ["química", 24.12, 24.54], ["que", 24.61, 24.7], ["se", 24.84, 24.89], ["escapa", 24.89, 25.24], ["entre", 25.31, 25.59], ["tus", 25.59, 25.72], ["manos.", 25.76, 26.28],
];
const fichas: Ficha[] = frase.map(([texto, inicio, fin], i) => ({ texto, inicio, fin, origen: [i, i + 1] }));

it("un final dicho rápido se alivia aunque haga falta mover dos palabras, sin perder ni desordenar ninguna", () => {
  const r = suavizarRitmo(agrupar(fichas), 24, 26.334);
  expect(ritmo(r, 26.334)).toBeLessThanOrEqual(MAX_CPS);
  expect(r.flat().map((f) => f.texto)).toEqual(frase.map(([t]) => t));
});
