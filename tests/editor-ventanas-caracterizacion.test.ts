/** Fija lo que pinta el editor (EditorProyecto) en sus estados principales, para poder partir EditorVentanas sin cambiarlo. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// Las horas se pintan en la zona de quien mira: se fija para que GitHub (UTC) vea lo mismo que la PC.
process.env.TZ = "America/Costa_Rica";

let vista: unknown = null;
vi.mock("@/components/comun", async (original) => {
  const real = await original<typeof import("@/components/comun")>();
  return {
    ...real,
    useSondeo: (url: string) => {
      if (url.includes("/api/plantillas")) return { datos: { plantillas: [{ slug: "base", nombre: "Base" }] }, error: null, recargar: async () => {} };
      if (url.includes("/asistente")) return { datos: { recomendaciones: [] }, error: null, recargar: async () => {} };
      if (/\/api\/proyectos\/p1$/.test(url)) return { datos: vista, error: null, recargar: async () => {} };
      return { datos: null, error: null, recargar: async () => {} };
    },
  };
});

import { EditorProyecto } from "@/components/editor-proyecto";

const escena = (i: number) => ({
  id: `e${i}`, indice: i, inicio: i * 3, duracion: 3, duracionOriginal: 3, texto: `Texto de la escena ${i + 1}`, detalle: [], efectos: { transicion: null, movimiento: null, velocidad: 1, color: null, efectos: null },
  correcciones: [],
  visual: { asset: `a${i}`, ruta: `v${i}.mp4`, source: "mpt", licencia: "CC0", tipo: "video", inicio: 0, ajuste: "cover", ancla: "centro", prompt: null, encuadre: { elegida: "centro", actual: { todo: true }, cara: null, siguiendoCara: false, opciones: [{ id: "centro", etiqueta: "Centro", ayuda: "Al centro", ajuste: "cover", ancla: "centro", visible: { todo: false, x: 0, y: 0, w: 0.5, h: 1 } }] } },
  voz: { asset: `s${i}`, source: "tts", ruta: `s${i}.wav`, voz: null as string | null },
  grupos: [],
});
const trabajo = (o: object) => ({ id: "t1", tipo: "render.entregar", estado: "corriendo", creado: "2026-01-02T00:00:00Z", ...o });
const render = (o: object = {}) => ({
  id: "r1", versionNumero: 2, perfil: "shorts-9x16", ruta: "final.mp4", estado: "aprobado", duracion: 6, segundos: 40, creado: "2026-01-01T00:00:00Z", srt: true,
  informeQc: { aprobado: true, reglas: [{ id: "x", nombre: "Sonoridad", ok: true, medido: -14, objetivo: "-14" }], fotogramas: [], master: "master.mp4" }, ...o,
});
const extras = {
  destino: { comercial: false, plataformas: [], master: false, marca: false }, textos: [],
  estilo: { efectos: null, transicion: null, curva: null }, libres: [], musica: null, confianza: { medidas: 3, dudosas: 1, proporcion: 0.3 },
};
const base = (o: Record<string, unknown> = {}, fila: Record<string, unknown> = {}) => ({
  fila: {
    id: "p1", slug: "mi-video", nombre: "Mi video", tema: "Un tema distinto", formato: "9:16", plantilla: "base", estado: "entregado", versionActual: 2,
    versiones: [{ numero: 1, nota: "Inicio", creado: "2026-01-01T00:00:00Z", hash: "a" }, { numero: 2, nota: "Cambio", creado: "2026-01-01T01:00:00Z", hash: "b" }],
    renders: [render()], trabajos: [], lote: null, publicaciones: [], ...fila,
  },
  p: { voz: { motor: "kokoro", voz: "ef_dora", velocidad: 1, idioma: "es" }, mostrar: [{ de: "a", a: "b" }], formato: "9:16", plantilla: "base" },
  escenas: [escena(0), escena(1)], total: 6, extras, carasPendientes: false, subtitulosRapidos: null, voces: null, ...o,
});
/** Los ids de useId cambian con la profundidad del árbol, no con lo que se ve: se igualan. */
const pintar = (v: unknown) => {
  vista = v;
  return renderToStaticMarkup(createElement(EditorProyecto, { id: "p1" })).replace(/_R_[a-z0-9]+_/g, "_R_");
};

beforeAll(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-02-01T00:00:00Z")); });
afterAll(() => vi.useRealTimers());

describe("EditorProyecto (caracterización)", () => {
  it("cargando", () => { expect(pintar(null)).toMatchSnapshot(); });
  it("video listo y al día", () => { expect(pintar(base())).toMatchSnapshot(); });
  it("render en curso", () => {
    expect(pintar(base({}, { trabajos: [trabajo({ estado: "corriendo", progreso: 0.4, etapa: "mezclando" })] }))).toMatchSnapshot();
  });
  it("render fallido", () => {
    expect(pintar(base({}, { trabajos: [trabajo({ estado: "fallido", error: "boom", usaGpu: true })], renders: [render({ creado: "2025-01-01T00:00:00Z" })] }))).toMatchSnapshot();
  });
  it("QC con faltas, con cambios sin crear y sin extras", () => {
    const r = render({ estado: "rechazado", informeQc: { aprobado: false, reglas: [{ id: "x", nombre: "Sonoridad", ok: false, medido: -20, objetivo: "-14" }], fotogramas: [] } });
    const versiones = [{ numero: 1, nota: "a", creado: "2026-01-01T00:00:00Z", hash: "a" }, { numero: 2, nota: "b", creado: "2026-01-01T00:00:00Z", hash: "b" }, { numero: 3, nota: "c", creado: "2026-01-01T02:00:00Z", hash: "c" }];
    expect(pintar(base({ extras: null }, { renders: [r], versionActual: 3, versiones }))).toMatchSnapshot();
  });
  it("sin proyecto armado: creando, fallo, cancelado y traduciendo", () => {
    const sinP = (trabajos: object[]) => pintar(base({ p: null, escenas: [] }, { renders: [], trabajos }));
    expect(sinP([trabajo({ tipo: "proyecto.crear", estado: "corriendo", etapa: "guion" })])).toMatchSnapshot();
    expect(sinP([trabajo({ tipo: "proyecto.crear", estado: "fallido", error: "x", usaGpu: false })])).toMatchSnapshot();
    expect(sinP([trabajo({ tipo: "proyecto.crear", estado: "cancelado" })])).toMatchSnapshot();
    expect(sinP([trabajo({ tipo: "proyecto.crear", estado: "pausado" })])).toMatchSnapshot();
    expect(sinP([trabajo({ tipo: "proyecto.traducir", estado: "corriendo" })])).toMatchSnapshot();
  });
  it("clip ajeno y avisos de subtítulos rápidos", () => {
    const ex = { ...extras, clip: { url: "https://x.y/v", titulo: "Un clip", canal: "Canal", inicio: 1.2, fin: 9.1, encuadre: "centro", reencuadre: "cara", credito: "c", descripcion: "d" } };
    expect(pintar(base({ extras: ex, subtitulosRapidos: { bloquea: true, escenas: [{ id: "e1", indice: 1, cps: 30 }] } }, { lote: { nombre: "Lote 1" }, tema: "Mi video" }))).toMatchSnapshot();
  });
  it("voz elegida distinta de la que suena", () => {
    const e = escena(0);
    e.voz.voz = "otra";
    expect(pintar(base({ escenas: [e, escena(1)], voces: { elegida: "ef_dora", nombres: { ef_dora: "Dora" } } }))).toMatchSnapshot();
  });
});
