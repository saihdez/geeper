/**
 * «Arreglar todo»: qué puede corregir Geeper solo de lo que marcó la revisión del último video, sin
 * inventar nada. Puro (sin disco ni IA); la ruta `arreglar` lo aplica, acorta los subtítulos y vuelve a crear
 * el video. Lo que pide criterio (derechos, una imagen borrosa, un texto tapado) queda dicho en `quedan`.
 */
import { origenClip } from "./clips";
import { UMBRAL_DUDOSA } from "./confianza";
import type { Edicion } from "./ediciones";
import { pista, type Proyecto } from "./esquema";
import { ENTRADA, duracionEscenas, escenasEnLinea, todosLosGrupos } from "./linea";
import { cpsDeGrupos, OBJETIVO, revisarSubtitulos } from "./qc";

/** Acercamiento lento y parejo: la imagen no llega a detenerse. */
const MOVER = { desde: { escala: 1, x: 0, y: 0 }, hasta: { escala: 1.08, x: 0, y: 0 }, curva: "lineal" } as const;

/** Escenas que se ven en un tramo congelado y no tienen movimiento propio. */
export function moverCongeladas(p: Proyecto, medido: unknown): Edicion[] {
  const tramos = (medido as { congelados?: { inicio: number; dur: number }[] } | null)?.congelados ?? [];
  return escenasEnLinea(p)
    .filter((e) => !e.visual.movimiento && tramos.some((t) => t.inicio < e.inicio + e.duracion && t.inicio + t.dur > e.inicio))
    .map((e) => ({ tipo: "efectosVisual", escena: e.escena.id, movimiento: MOVER }));
}

/**
 * Palabras dudosas que no hace falta escuchar: con la voz de Geeper se oye exactamente el guion, y si la de
 * antes y la de después tienen buen tiempo, la del medio está donde dice. En una grabación o un clip no vale.
 */
export function palabrasSeguras(p: Proyecto): Edicion[] {
  if (origenClip(p) || pista(p, "voz").clips.some((c) => p.assets[c.asset]?.source === "archivo")) return [];
  const todas = escenasEnLinea(p).flatMap((e) => e.escena.palabras.map((w, i) => ({ escena: e.escena.id, i, c: w.confianza })));
  const buena = (x: (typeof todas)[number] | undefined) => !x || (x.c !== undefined && x.c >= UMBRAL_DUDOSA);
  return todas.flatMap((x, k) => (x.c !== undefined && !buena(x) && buena(todas[k - 1]) && buena(todas[k + 1])
    ? [{ tipo: "confirmarPalabras" as const, escena: x.escena, desde: x.i, hasta: x.i + 1 }] : []));
}

export interface FraseLarga { escena: string; desde: number; hasta: number; texto: string; max: number }

/** Subtítulos que pasan muy rápido o no caben, con el largo que sí se puede leer. */
export function frasesPorAcortar(p: Proyecto): FraseLarga[] {
  const grupos = todosLosGrupos(p);
  const fin = ENTRADA + duracionEscenas(p);
  const cps = cpsDeGrupos(grupos, fin);
  const { cpl, malosForma } = revisarSubtitulos(p.formato, grupos, fin, p.plataformas);
  const fichas = grupos.flatMap((g) => g.fichas);
  const out: FraseLarga[] = [];
  for (const [k, g] of grupos.entries()) {
    const larga = malosForma.some((m) => m.startsWith(`«${g.texto}»`));
    if (cps[k]! <= OBJETIVO.maxCps && !larga) continue;
    let [desde, hasta] = [Math.min(...g.fichas.map((f) => f.origen[0])), Math.max(...g.fichas.map((f) => f.origen[1]))];
    // Una corrección anterior puede abarcar varios subtítulos: se acorta entera para no perder sus palabras.
    let suyas = g.fichas;
    for (let antes = 0; antes !== suyas.length;) {
      antes = suyas.length;
      suyas = fichas.filter((f) => f.escena === g.escena && f.origen[0] < hasta && f.origen[1] > desde);
      desde = Math.min(...suyas.map((f) => f.origen[0]));
      hasta = Math.max(...suyas.map((f) => f.origen[1]));
    }
    const texto = suyas.map((f) => f.texto).join(" ");
    const max = Math.floor(texto.length * Math.min((OBJETIVO.maxCps * 0.95) / Math.max(cps[k]!, 1), 1, larga ? (cpl * 1.8) / g.texto.length : 1));
    const previa = out.find((f) => f.escena === g.escena && f.desde === desde && f.hasta === hasta);
    if (previa) previa.max = Math.min(previa.max, max);
    else out.push({ escena: g.escena, desde, hasta, texto, max });
  }
  return out;
}

const cifras = (t: string) => (t.match(/\d+/g) ?? []).join(" ");

/** Las frases que la IA acortó bien: más cortas de verdad, con las mismas cifras y sin quedar vacías. */
export function aceptarFrases(frases: FraseLarga[], cortas: string[]): Edicion[] {
  return frases.flatMap((f, i) => {
    const texto = cortas[i]?.replace(/\s+/g, " ").trim() ?? "";
    return texto && texto.length <= f.max && cifras(texto) === cifras(f.texto)
      ? [{ tipo: "corregirSubtitulo" as const, escena: f.escena, desde: f.desde, hasta: f.hasta, texto }] : [];
  });
}
