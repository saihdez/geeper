import { describe, expect, it } from "vitest";
import { espacioProyecto, presupuestoCharla, TOPE_CHARLA, topeCharla, avisoMensajeLargo, errorLegible, esMotorLocal, mensajeConAdjunto, prepararAdjunto, recortarCharla, separarPensamiento, TEXTO_ERROR_CONTEXTO, textoEspera, viajaPorRed } from "@/servicios/shady/charla";

describe("separarPensamiento", () => {
  it("deja igual una respuesta sin razonamiento", () => {
    expect(separarPensamiento("  Hola  ")).toEqual({ pensamiento: null, respuesta: "Hola", incompleta: false });
  });

  it("separa el razonamiento entre etiquetas", () => {
    expect(separarPensamiento("<think>Veamos…</think>\n\nUsa el botón Exportar.")).toEqual({ pensamiento: "Veamos…", respuesta: "Usa el botón Exportar.", incompleta: false });
  });

  it("entiende cuando el modelo sólo cierra la etiqueta", () => {
    expect(separarPensamiento("Pienso en esto</think>Listo.")).toEqual({ pensamiento: "Pienso en esto", respuesta: "Listo.", incompleta: false });
  });

  it("marca incompleta una respuesta que se cortó pensando", () => {
    expect(separarPensamiento("<think>Primero reviso")).toEqual({ pensamiento: "Primero reviso", respuesta: "", incompleta: true });
  });

  it("un razonamiento vacío no cuenta", () => {
    expect(separarPensamiento("<think>\n</think>Sí.").pensamiento).toBeNull();
  });
});

describe("recortarCharla", () => {
  const m = (rol: "persona" | "ia", n: number) => ({ rol, texto: "x".repeat(n) });

  it("manda todo si cabe", () => {
    const r = recortarCharla([m("persona", 10), m("ia", 10), m("persona", 10)], 100);
    expect(r.olvidados).toBe(0);
    expect(r.mensajes).toHaveLength(3);
  });

  it("olvida los primeros cuando no cabe", () => {
    const r = recortarCharla([m("persona", 60), m("ia", 30), m("persona", 30)], 70);
    expect(r.olvidados).toBe(1);
    expect(r.mensajes.map((x) => x.texto.length)).toEqual([30, 30]);
  });

  it("el último siempre va, aunque sea largo", () => {
    const r = recortarCharla([m("persona", 10), m("persona", 500)], 100);
    expect(r.mensajes).toHaveLength(1);
    expect(r.olvidados).toBe(1);
  });

  it("no le vuelve a mandar al modelo su razonamiento", () => {
    const r = recortarCharla([{ rol: "ia" as const, texto: "<think>muy largo</think>Corto." }, m("persona", 5)]);
    expect(r.mensajes[0]?.texto).toBe("Corto.");
  });

  it("como mucho 40 mensajes", () => {
    const r = recortarCharla(Array.from({ length: 50 }, () => m("persona", 1)));
    expect(r.mensajes).toHaveLength(40);
    expect(r.olvidados).toBe(10);
  });
});

describe("la espera", () => {
  it("cuenta los segundos y explica la carga del modelo local", () => {
    expect(textoEspera(3, true)).toBe("Pensando… 3 s");
    expect(textoEspera(20, true)).toMatch(/cargando la IA de esta computadora/);
    expect(textoEspera(20, false)).toBe("Pensando… 20 s");
    expect(textoEspera(50, false)).toMatch(/Sigue trabajando/);
  });

  it("sabe qué modelos corren en esta computadora", () => {
    expect(esMotorLocal("local", true)).toBe(true);
    expect(esMotorLocal("basalt:qwen4", true)).toBe(true);
    expect(esMotorLocal("auto", false)).toBe(true);
    expect(esMotorLocal("auto", true)).toBe(false);
    expect(esMotorLocal("nemotron-lightning", true)).toBe(false);
    expect(esMotorLocal("chatgpt:gpt-5", true)).toBe(false);
    expect(esMotorLocal("claude:opus", true)).toBe(false);
  });
});

describe("adjuntar un archivo a la charla", () => {
  it("corta los archivos largos y lo marca", () => {
    const a = prepararAdjunto("notas.md", "x".repeat(9000));
    expect(a?.contenido).toHaveLength(8000);
    expect(a?.cortado).toBe(true);
    expect(prepararAdjunto("vacio.txt", "  ")).toBeNull();
    expect(prepararAdjunto("foto.txt", "a\u0000b")).toBeNull();
  });

  it("pone el archivo antes del mensaje", () => {
    const a = { nombre: "plan.md", contenido: "paso 1", cortado: true };
    expect(mensajeConAdjunto("¿Qué opinas?", a)).toBe("Archivo adjunto «plan.md» (recortado por tamaño):\n<<<\npaso 1\n>>>\n\n¿Qué opinas?");
    expect(mensajeConAdjunto("", a)).toMatch(/Analiza el archivo adjunto\.$/);
    expect(mensajeConAdjunto("hola", null)).toBe("hola");
  });
});

describe("mensajes que no entran", () => {
  it("avisa antes de mandar un mensaje gigante", () => {
    expect(avisoMensajeLargo("x".repeat(100))).toBeNull();
    expect(avisoMensajeLargo("x".repeat(13_000))).toMatch(/Pártelo en mensajes más cortos/);
  });

  it("traduce el error de contexto del modelo", () => {
    expect(errorLegible('{"error":{"type":"exceed_context_size_error"}}')).toBe(TEXTO_ERROR_CONTEXTO);
    expect(errorLegible("This model's maximum context length is 8192 tokens")).toBe(TEXTO_ERROR_CONTEXTO);
    expect(errorLegible("La tarjeta está ocupada")).toBe("La tarjeta está ocupada");
  });
});

describe("viajaPorRed", () => {
  const nada = { nube: false, claude: false, codex: false };
  it("los modelos de esta PC no viajan", () => {
    for (const m of ["local", "basalt:qwen4", "lms:qwen4-35b-a3b", "gguf:x", "magnitude:auto", "auto-sin-censura"]) expect(viajaPorRed(m, { ...nada, nube: true })).toBe(false);
  });
  it("Nemotron, Claude y ChatGPT viajan", () => {
    for (const m of ["nemotron-ultra", "claude:sonnet", "chatgpt:gpt-6.2-sol", "opus"]) expect(viajaPorRed(m, nada)).toBe(true);
  });
  it("Automático viaja sólo si hay algún modelo de internet conectado", () => {
    expect(viajaPorRed("auto", nada)).toBe(false);
    expect(viajaPorRed("auto", { ...nada, nube: true })).toBe(true);
    expect(viajaPorRed("auto", { ...nada, claude: true })).toBe(true);
  });
});

describe("presupuesto de la conversación local", () => {
  it("reserva espacio para instrucciones y respuesta sin reducir los motores en línea", () => {
    expect(presupuestoCharla(true, 4096)).toBe(5120);
    expect(presupuestoCharla(true, 8192)).toBeGreaterThan(5120);
    expect(presupuestoCharla(false, 4096)).toBe(TOPE_CHARLA);
    expect(presupuestoCharla(true, 64000)).toBe(TOPE_CHARLA);
  });

  it("usa la ventana del catálogo y, si falta, la de cada motor local", () => {
    const nada = { nube: false };
    expect(topeCharla("gguf:x", { ...nada, modelos: [{ id: "gguf:x", contexto: 8192 }] })).toBe(presupuestoCharla(true, 8192));
    expect(topeCharla("gguf:x", { ...nada, modelos: [{ id: "gguf:x" }] })).toBe(presupuestoCharla(true, 32768));
    expect(topeCharla("lms:x", nada)).toBe(presupuestoCharla(true, 32768));
    expect(topeCharla("basalt:x", nada)).toBe(presupuestoCharla(true, 64000));
    expect(topeCharla("auto", nada)).toBe(presupuestoCharla(true));
    expect(topeCharla("claude:opus", nada)).toBe(TOPE_CHARLA);
  });

  it("conserva el turno actual aunque se recorten el proyecto y el historial", () => {
    const texto = "x".repeat(5100);
    const { prefijo, restante, recortado } = espacioProyecto(5120, texto, "y".repeat(10000));
    const r = recortarCharla([{ rol: "ia", texto: "antes" }, { rol: "persona", texto }], restante);
    expect(recortado).toBe(true);
    expect(prefijo.length + texto.length).toBe(5120);
    expect(r.mensajes).toEqual([{ rol: "persona", texto }]);
  });
});
