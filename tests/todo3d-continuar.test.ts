/** «Continuar el video 3D»: qué falta, cuánto tarda y qué escena a medias se retoma. */
import { describe, expect, it } from "vitest";
import { textoDuracion } from "@/components/panel-todo3d";
import { minutosTodo3d, pendientes3d } from "@/servicios/director3d";
import { corridaParaRetomar, Pedido3d, type Corrida3d } from "@/servicios/escenas3d";
import { proyectoDePrueba } from "./fixtures";

const colores = { fondo: "#101010", fondo2: null, principal: "#ff0000", acento: "#ffffff" };
const pedido = (x: Partial<Pedido3d> = {}) => Pedido3d.parse({ plantilla: "texto", texto: "Hola", colores, ...x });
const corrida = (x: Partial<Corrida3d>): Corrida3d => ({ id: "c1", titulo: "t", creada: "2026-11-28T00:00:00Z", estado: "fallida", pedido: pedido(), deVideo: "p1", deEscena: "e01", ...x });

describe("qué falta en 3D", () => {
  it("cuenta sólo las escenas que siguen con la imagen de MPT", () => {
    const p = proyectoDePrueba();
    expect(pendientes3d(p).map((x) => x.numero)).toEqual([1, 2, 3]);
    p.assets["clip-02"] = { ...p.assets["clip-02"]!, source: "archivo" };
    expect(pendientes3d(p).map((x) => x.numero)).toEqual([1, 3]);
  });

  it("el tiempo sale de lo medido en la PC (5,2 s por cuadro a 30 cuadros por segundo)", () => {
    expect(minutosTodo3d(7.8)).toBe(20);
    expect(minutosTodo3d(0)).toBe(1);
    expect(textoDuracion(20)).toBe("unos 20 minutos");
    expect(textoDuracion(90)).toBe("una hora y media");
    expect(textoDuracion(125)).toBe("unas 2 horas");
  });
});

describe("retomar la escena a medias", () => {
  it("la misma escena del mismo video, sin terminar y con el mismo pedido (sin mirar los nombres de archivo)", () => {
    const q = { proyecto: "p1", escena: "e01", pedido: pedido() };
    expect(corridaParaRetomar([corrida({ pedido: { ...pedido(), archivo_voz: "voz-subida.wav" } })], q)?.id).toBe("c1");
    expect(corridaParaRetomar([corrida({ estado: "hecha" })], q)).toBeNull();
    expect(corridaParaRetomar([corrida({ deEscena: "e07" })], q)).toBeNull();
    expect(corridaParaRetomar([corrida({ deVideo: "otro" })], q)).toBeNull();
    expect(corridaParaRetomar([corrida({ pedido: pedido({ texto: "Otro" }) })], q)).toBeNull();
    // Las de antes de esta versión no dicen su escena: no se adivinan.
    expect(corridaParaRetomar([corrida({ deEscena: undefined })], q)).toBeNull();
  });

  it("si hay varias, la más nueva", () => {
    const q = { proyecto: "p1", escena: "e01", pedido: pedido() };
    const r = corridaParaRetomar([corrida({ id: "vieja", creada: "2026-11-27T00:00:00Z" }), corrida({ id: "nueva", creada: "2026-11-28T10:00:00Z" })], q);
    expect(r?.id).toBe("nueva");
  });
});
