import { describe, expect, it } from "vitest";
import { filtrarAcciones } from "@/components/shady-skills";
import { conversacionMarkdown, desdeUltimoResumen, mensajeResumen, pedidoResumen, tocaResumir, UMBRAL_RESUMEN, usoContexto } from "@/servicios/shady/compactar";

const p = (texto: string) => ({ rol: "persona" as const, texto });
const ia = (texto: string) => ({ rol: "ia" as const, texto });

describe("resumir la conversación (/compact)", () => {
  it("mide sólo desde el último resumen y sin el razonamiento", () => {
    expect(usoContexto([p("a".repeat(50)), ia("<think>xxxxxxxxxx</think>" + "b".repeat(50))], 1000)).toBeCloseTo(0.1);
    const conResumen = [p("a".repeat(900)), mensajeResumen("corto"), p("hola")];
    expect(desdeUltimoResumen(conResumen)).toHaveLength(2);
    expect(usoContexto(conResumen, 1000)).toBeLessThan(0.1);
  });

  it("toca resumir al pasar el umbral, y sólo si hay algo que resumir", () => {
    const lleno = [p("a".repeat(400)), ia("b".repeat(400)), p("c".repeat(100))];
    expect(usoContexto(lleno, 1000)).toBeGreaterThanOrEqual(UMBRAL_RESUMEN);
    expect(tocaResumir(lleno, 1000)).toBe(true);
    expect(tocaResumir([p("a".repeat(990))], 1000)).toBe(false);
    expect(tocaResumir([p("a"), ia("b"), p("c")], 1000)).toBe(false);
  });

  it("el pedido lleva la charla (recortada si no cabe) y el resumen queda marcado", () => {
    const pedido = pedidoResumen([p("quiero un logo azul"), ia("<think>…</think>Te propongo tres")], 10_000);
    expect(pedido).toContain("Persona: quiero un logo azul");
    expect(pedido).toContain("ShadyAI: Te propongo tres");
    expect(pedido).not.toContain("<think>");
    expect(pedidoResumen([p("x".repeat(500))], 100)).toContain("…");
    expect(mensajeResumen("<think>a</think>Lo hablado")).toMatchObject({ rol: "persona", resumen: true });
    expect(mensajeResumen("Lo hablado").texto).toMatch(/Lo hablado$/);
  });

  it("exporta a Markdown con lo que la persona vio", () => {
    const md = conversacionMarkdown([{ ...p("texto con adjunto"), visible: "hola" }, ia("respuesta"), mensajeResumen("resumen")]);
    expect(md).toContain("**Tú:**\n\nhola");
    expect(md).toContain("respuesta");
    expect(md).toContain("> **Resumen**");
  });
});

describe("acciones del menú /", () => {
  const acciones = [{ comando: "compact", titulo: "Resumir la conversación" }, { comando: "modelo", titulo: "Cambiar modelo" }];
  it("filtra por comando o por palabra del título", () => {
    expect(filtrarAcciones(acciones, "comp").map((a) => a.comando)).toEqual(["compact"]);
    expect(filtrarAcciones(acciones, "resu").map((a) => a.comando)).toEqual(["compact"]);
    expect(filtrarAcciones(acciones, "")).toHaveLength(2);
    expect(filtrarAcciones(acciones, "zzz")).toEqual([]);
  });
});

it("incluye las instrucciones del resumen en el presupuesto de una ventana pequeña", () => {
  const resumen = pedidoResumen([p("x".repeat(9000)), ia("lo último")], 5120);
  expect(resumen.length).toBeLessThanOrEqual(5120);
  expect(resumen).toContain("lo último");
});
