import { beforeEach, describe, expect, it, vi } from "vitest";
import { frasesParaLeer, guiaGeepy, respuestaDudosa, respuestaHablada, separarConsulta } from "@/lib/geepy";
import { LECTURA_CONECTORES } from "@/servicios/geepy-conectores";
import { argsPregunta } from "@/servicios/claude-texto";
import { aprobarHablando, guardarPlan, planPropuesto, type PasoPlan } from "@/components/plan-asistente";

describe("lo que Geepy lee en voz alta", () => {
  it("corta por frases y junta las muy cortas con la que sigue", () => {
    expect(frasesParaLeer("Hola. Tienes tres videos sin terminar en tu lista. ¿Abro el primero de ellos?")).toEqual([
      "Hola. Tienes tres videos sin terminar en tu lista.", "¿Abro el primero de ellos?"]);
  });
  it("no pierde palabras ni pasa del tope con una frase larguísima", () => {
    const largo = "palabra ".repeat(120).trim();
    const trozos = frasesParaLeer(largo);
    expect(trozos.join(" ")).toBe(largo);
    expect(Math.max(...trozos.map((x) => x.length))).toBeLessThanOrEqual(240);
    expect(frasesParaLeer("x".repeat(500)).join("")).toBe("x".repeat(500));
  });
  it("sin nada que decir no hay trozos", () => expect(frasesParaLeer("  ")).toEqual([]));
});

describe("el «sí» hablado", () => {
  it.each(["Sí.", "Dale, hazlo", "Sí, por favor.", "ok sí", "Yes, go ahead"])("aprueba: %s", (x) => expect(respuestaHablada(x)).toBe("si"));
  it.each(["No.", "No, gracias", "Todavía no", "Cancélalo", "No, not now", "sí no"])("rechaza: %s", (x) => expect(respuestaHablada(x)).toBe("no"));
  it.each(["Bueno", "Listo", "Sí, pero con otra foto", "Hazlo en azul", "", "¿Qué video es ese?"])("no decide: «%s»", (x) => expect(respuestaHablada(x)).toBeNull());
});

it("un «sí» mal oído se vuelve a preguntar; un pedido, no", () => {
  expect(["Se iba.", "Se...", "SAVE", "Nose."].map(respuestaDudosa)).toEqual([true, true, true, true]);
  expect(["Hazlo en azul", "Otra foto"].map(respuestaDudosa)).toEqual([false, false]);
});

describe("aprobar un plan hablando", () => {
  beforeEach(() => vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {} }));
  const plan = (mas: Partial<PasoPlan>) => guardarPlan({ id: "p", proyecto: null, estado: "propuesto",
    pasos: [{ mano: "imagen.crear", resumen: "", datos: {}, faltan: [], campos: [], estado: "pendiente", ...mas } as unknown as PasoPlan] });
  it("empieza si está completo", () => {
    plan({});
    expect(aprobarHablando("p", null)).toBe(true);
    expect(planPropuesto()).toBeNull();
  });
  it.each([{ mano: "video.publicar" }, { aparte: "Usa la tarjeta" }, { faltan: ["tema"] }, { usaProyecto: true }])("lo delicado o incompleto queda para la pantalla: %o", (mas) => {
    plan(mas as Partial<PasoPlan>);
    expect(aprobarHablando("p", null)).toBe(false);
    expect(planPropuesto()?.id).toBe("p");
  });
  it("no aprueba un plan que ya no es el de la charla", () => {
    plan({});
    expect(aprobarHablando("otro", null)).toBe(false);
  });
});

describe("las cuentas de la persona", () => {
  it("separa la consulta de lo que se dice", () => {
    expect(separarConsulta("Ya lo miro. [[conectores: reuniones del 29 de diciembre]]")).toEqual({ texto: "Ya lo miro.", consulta: "reuniones del 29 de diciembre" });
    expect(separarConsulta("Hola").consulta).toBeNull();
  });
  it("sólo se ofrece cuando se puede", () => {
    expect(guiaGeepy({ conectores: true })).toContain("[[conectores:");
    expect(guiaGeepy({ conectores: false })).not.toContain("[[conectores:");
  });
  it("Claude recibe sólo herramientas que leen, sin comodines", () => {
    expect(LECTURA_CONECTORES.filter((x) => /\*|send|create|delete|trash|update|draft|reply|forward|move|share_|label_|respond|upload|copy/.test(x))).toEqual([]);
    const args = argsPregunta("haiku", { conectores: LECTURA_CONECTORES, json: false }, "s");
    expect(args[args.indexOf("--tools") + 1]).toBe("ToolSearch");
    expect(args[args.indexOf("--permission-mode") + 1]).toBe("dontAsk");
    expect(args.join(" ")).not.toMatch(/Bash|Read |WebFetch/);
  });
});
