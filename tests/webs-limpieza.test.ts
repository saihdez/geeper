import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import en from "../mensajes/en/invitaciones.json";
import es from "../mensajes/es/invitaciones.json";
import { aplicar } from "@/lib/webs/acciones";
import { type Nodo, RespuestaIa, revisarCambios } from "@/lib/webs/disenador-ia";
import type { Web } from "@/lib/webs/esquema";
import { esBrillo, limpiarHtml, limpiarWeb, sinAdornos } from "@/lib/webs/limpieza";
import { pendientes } from "@/lib/webs/revisar";
import { seccionesIniciales } from "@/lib/webs/textos";

const negocio = { nombre: "La Espiga", preset: "restaurante" as const, idioma: "es", whatsapp: "88888888", descripcion: "Pan de masa madre" };
const web = (secciones: Web["secciones"]): Web => ({ version: 1, id: "w1", negocio, objetivo: "escriban", estilo: { tema: "limpio", movimiento: "suave" }, secciones, actualizada: "" });

describe("limpieza de los textos de una web", () => {
  it.each([
    ["🚀 ¡¡Ofertas de hoy!! 🔥", "¡Ofertas de hoy!"],
    ["Hecho con ❤️ en Heredia 🇨🇷.", "Hecho con en Heredia."],
    ["Uno 👩🏽‍💻\nDos ✨ tres", "Uno\nDos tres"],
  ])("«%s» queda «%s»", (antes, despues) => expect(sinAdornos(antes)).toBe(despues));

  it("no toca lo que está bien ni deja un texto vacío", () => {
    for (const t of ["Pan © 2026 · 100 % natural™", "1. Elige  2. Paga", "¡Hola!", "A → B ✓", "🔥🔥", "Mesa #4 * 2"]) expect(sinAdornos(t)).toBe(t);
  });

  it("limpia toda la web de una vez, dice qué cambió y no marca los textos como revisados", () => {
    const w = web([{ id: "p", tipo: "portada", variante: "", borrador: true, datos: { titulo: "✨ Pan", boton: "Pide ya.", items: [{ titulo: "🥖 Baguette", texto: "Rica!!", puntos: ["🧈 Mantequilla"] }] } }]);
    expect(limpiarWeb(w).cambios.map((c) => c.despues)).toEqual(["Pan", "Pide ya", "Baguette", "Rica!", "Mantequilla"]);
    const limpia = aplicar(w, { accion: "limpiar" });
    expect(limpia.secciones[0]!.borrador).toBe(true);
    expect(aplicar(limpia, { accion: "limpiar" })).toBe(limpia);
    expect(limpiarWeb(web(seccionesIniciales(negocio, "vender"))).cambios).toEqual([]);
  });

  it("una web diseñada a mano avisa sin frenar", () => {
    const p = pendientes({ ...web([]), libre: true }, { adornos: true });
    expect(p).toMatchObject([{ clave: "adornos", importante: false }]);
  });

  it("los textos salen en los dos idiomas", () => {
    for (const [locale, messages] of [["es", es], ["en", en]] as const) {
      const t = createTranslator({ locale, messages, namespace: "webPublicar.limpieza", onError: (e) => { throw e; } });
      expect(t("arreglar", { n: 3 })).toContain("3");
      expect(t("arreglar", { n: 1 })).not.toContain("1");
      expect(t("mas", { n: 2 })).toContain("2");
    }
  });
});

describe("lo que propone la IA del diseñador sale limpio", () => {
  const nodos: Nodo[] = [{ id: "c1", padre: null, tipo: "pagina", tag: "body" }, { id: "c2", padre: "c1", tipo: "text", tag: "h1", texto: "Pan" }];
  const ia = (pedido: string, cambio: object, n = nodos) =>
    revisarCambios(RespuestaIa.parse({ respuesta: "ok", cambios: [cambio] }), { nodos: n, pantalla: "todas", pedido }, { bloques: [], paginas: [], medios: [], familias: [] }).cambios[0];

  it("sin emojis, salvo que se pidan o la página ya los use", () => {
    const cambio = { tipo: "texto", id: "c2", texto: "🥖 Pan fresco!!" };
    expect(ia("mejora el título", cambio)).toMatchObject({ texto: "Pan fresco!" });
    expect(ia("ponle un emoji", cambio)).toMatchObject({ texto: "🥖 Pan fresco!!" });
    expect(ia("mejora el título", cambio, [nodos[0]!, { ...nodos[1]!, texto: "🥐 Pan" }])).toMatchObject({ texto: "🥖 Pan fresco!!" });
  });

  it("sin brillos ni degradados morados, salvo que se pidan", () => {
    const estilos = [{ propiedad: "box-shadow", valor: "0 0 20px #8b5cf6" }, { propiedad: "color", valor: "#111111" }];
    expect(ia("que destaque", { tipo: "estilo", id: "c2", estilos })).toMatchObject({ estilos: { color: "#111111" } });
    expect(ia("ponle brillo", { tipo: "estilo", id: "c2", estilos })).toMatchObject({ estilos: { "box-shadow": "0 0 20px #8b5cf6" } });
    expect(esBrillo("background-image", "linear-gradient(90deg,#8b5cf6,#ec4899)")).toBe(true);
    expect(esBrillo("background-image", "linear-gradient(90deg,#0f172a,#1e3a5f)")).toBe(false);
    expect(esBrillo("box-shadow", "0 8px 24px rgba(0,0,0,.2)")).toBe(false);
    expect(esBrillo("box-shadow", "0 0 0 2px #333")).toBe(false);
  });

  it("limpia el HTML nuevo sin romper etiquetas ni espacios", () => {
    const html = '<div style="padding:8px;box-shadow:0 0 20px #f0f"><span class="i">🍕</span><h3>🍞 Pan</h3><p>Hola <b>tú</b> y yo</p></div>';
    expect(limpiarHtml(html, { emojis: false, brillos: false })).toBe('<div style="padding:8px"><h3>Pan</h3><p>Hola <b>tú</b> y yo</p></div>');
    expect(limpiarHtml(html, { emojis: true, brillos: true })).toBe(html);
  });
});
