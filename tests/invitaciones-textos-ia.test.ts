import { describe, expect, it } from "vitest";
import { hashtagDe, promptTextos, textosDeIa, textosPulidos, type PedidoTextos } from "@/lib/invitaciones/textos-ia";

const pedido = (textos: PedidoTextos["textos"], x: Partial<PedidoTextos> = {}): PedidoTextos => ({ tipo: "xv", nombres: "Mariangel Campos Porras", fecha: "2027-02-20", textos, ...x });

describe("mejorar textos de la invitación", () => {
  it("sin IA: limpia mayúsculas y espacios y sugiere un hashtag", () => {
    expect(textosPulidos(pedido({ dressEstilo: "FORMAL", evitar: "  nada   de blanco ", regalos: "", hashtag: "" }))).toEqual({
      dressEstilo: "Formal", evitar: "nada de blanco", regalos: "", hashtag: "#MisXVMariangel",
    });
    expect(textosPulidos(pedido({ hashtag: "AnaYLuis 2030" })).hashtag).toBe("#AnaYLuis2030");
    expect(hashtagDe({ tipo: "boda", nombres: "Ana & Luis", fecha: "2030-12-15" })).toBe("#AnaYLuis2030");
  });
  it("con IA: respeta los límites y deja lo que la IA no devolvió", () => {
    const r = textosDeIa({ regalos: "x".repeat(500), hashtag: "Mis XV Mariangel!", nota: "ok" }, pedido({ dressEstilo: "Formal", evitar: "Evitar el blanco" }));
    expect(r.dressEstilo).toBe("Formal");
    expect(r.evitar).toBe("Evitar el blanco");
    expect(r.regalos.length).toBeLessThanOrEqual(300);
    expect(r.hashtag).toBe("#MisXVMariangel");
  });
  it("el pedido lleva los textos actuales y pide no inventar datos", () => {
    const p = promptTextos(pedido({ regalos: "Lluvia de sobres" }));
    expect(p).toContain("Lluvia de sobres");
    expect(p).toMatch(/No inventes datos/);
  });
});
