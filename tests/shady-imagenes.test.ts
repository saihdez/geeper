import { describe, expect, it } from "vitest";
import es from "../mensajes/es/shady-imagenes.json";
import en from "../mensajes/en/shady-imagenes.json";
import { ideasValidas, segundosDesde, segundosEstimados, TEMAS_IDEAS, textoSegundos } from "@/servicios/shady/imagenes-ideas";
import { comoTrabajoImagen, HERRAMIENTA_SHADY, PedidoShady } from "@/servicios/shady/imagenes";

const CLAVE = "3f1c2b8a-4d5e-4f60-8a7b-9c0d1e2f3a4b";

describe("Descubrir: ideas por tema", () => {
  for (const [idioma, textos] of [["es", es], ["en", en]] as const) {
    it(`los 10 temas tienen nombre y al menos 4 ideas completas (${idioma})`, () => {
      expect(TEMAS_IDEAS).toHaveLength(10);
      for (const tema of TEMAS_IDEAS) {
        expect(textos.temas[tema], tema).toBeTruthy();
        const ideas = ideasValidas(textos.ideas[tema]);
        expect(ideas.length, tema).toBeGreaterThanOrEqual(4);
        for (const i of ideas) expect(i.pedido.length).toBeLessThanOrEqual(600);
      }
    });
  }

  it("descarta ideas mal armadas", () => {
    expect(ideasValidas([{ titulo: "a", pedido: "b" }, { titulo: "", pedido: "x" }, null, { titulo: 1 }])).toEqual([{ titulo: "a", pedido: "b" }]);
    expect(ideasValidas("nada")).toEqual([]);
  });

  it("los textos de es y en tienen las mismas claves", () => {
    const claves = (o: unknown, p = ""): string[] => (o && typeof o === "object" && !Array.isArray(o) ? Object.entries(o).flatMap(([k, v]) => claves(v, `${p}${k}.`)) : [p]);
    expect(claves(en).sort()).toEqual(claves(es).sort());
  });
});

describe("contador", () => {
  it("da los segundos y los escribe", () => {
    expect(segundosDesde(null, 1000)).toBe(0);
    expect(segundosDesde(new Date(0).toISOString(), 45_400)).toBe(45);
    expect(segundosDesde(new Date(5000).toISOString(), 1000)).toBe(0);
    expect(textoSegundos(45)).toBe("45 s");
    expect(textoSegundos(125)).toBe("2 min 05 s");
    expect(segundosEstimados(1)).toBeLessThan(segundosEstimados(4));
  });
});

describe("pedido", () => {
  it("valida el texto, la forma y la cantidad", () => {
    expect(PedidoShady.parse({ pedido: "  un gato  ", clave: CLAVE })).toMatchObject({ pedido: "un gato", formato: "cuadrada", cantidad: 1 });
    expect(() => PedidoShady.parse({ pedido: "a", clave: CLAVE })).toThrow();
    expect(() => PedidoShady.parse({ pedido: "un gato", cantidad: 3, clave: CLAVE })).toThrow();
    expect(() => PedidoShady.parse({ pedido: "un gato", formato: "redonda", clave: CLAVE })).toThrow();
    expect(() => PedidoShady.parse({ pedido: "un gato", clave: "no" })).toThrow();
  });

  const fila = (payload: unknown, resultado: unknown = null, extra: object = {}) => ({ id: "t1", estado: "hecho", etapa: "", progreso: 1, error: null, payload, resultado, creado: new Date(0), iniciado: null, terminado: null, ...extra });
  const plan = { clase: "image", modelo: "nano_banana_pro", prompt: "un gato", referencias: [], resolucion: "1280x1280", cantidad: 2 };

  it("sólo reconoce los pedidos de ShadyAI", () => {
    expect(comoTrabajoImagen(fila({ plan }))).toBeNull();
    expect(comoTrabajoImagen(fila({ plan, herramienta: "tablero" }))).toBeNull();
    const t = comoTrabajoImagen(fila({ plan, herramienta: HERRAMIENTA_SHADY }, { medios: ["m_" + "a".repeat(32), 3] }));
    expect(t).toMatchObject({ pedido: "un gato", cantidad: 2, medios: ["m_" + "a".repeat(32)] });
  });

  it("deja sólo el primer renglón del error", () => {
    const t = comoTrabajoImagen(fila({ plan, herramienta: HERRAMIENTA_SHADY }, null, { estado: "fallido", error: "Se cayó\n  at algo (/ruta/x.js:1)" }));
    expect(t?.error).toBe("Se cayó");
  });
});

describe("pedir sin tarjeta", () => {
  it("sin Wan2GP, pedir explica qué falta (y nunca llega a la cola)", async () => {
    const { revisarWan2gp } = await import("@/lib/instalar-wan2gp");
    if (!revisarWan2gp().falta) return; // con Wan2GP instalado sí encolaría en la base real: no se prueba aquí
    const { pedirImagenShady } = await import("@/servicios/shady/imagenes");
    await expect(pedirImagenShady(PedidoShady.parse({ pedido: "un gato naranja", clave: CLAVE }))).rejects.toThrow(/Wan2GP/);
  });
});
