import { describe, expect, it, vi } from "vitest";
import { ubicarMenu } from "@/components/shady-menus";
import { abrirMotorCodigo, abrirPuente, argsPuente, type MotorCodigo } from "@/servicios/shady/puente-codigo";
import { aEventos, aHerramientas, aMensajes, aMensajesConVista, leerRespuestaChat } from "@/servicios/shady/puente-formato";
import { esModeloDeEstaPc, ladoDe, PedidoCambio, sirveParaCodigo } from "@/servicios/shady/texto";

describe("qué modelos cambian código", () => {
  it("envía al puente el modelo elegido en el catálogo de NVIDIA", async () => {
    vi.stubEnv("GEEPER_NVIDIA_KEY", "prueba");
    vi.stubEnv("GEEPER_NUBE", "1");
    try {
      const modelo = "nvidia:z-ai/glm-5.3-flash";
      expect(PedidoCambio.parse({ modo: "cambiar", repo: "geeper", pedido: "prueba", modelo }).modelo).toBe(modelo);
      const motor = await abrirMotorCodigo(modelo, new AbortController().signal, () => {});
      expect(motor.cuerpo.model).toBe("z-ai/glm-5.3-flash");
      await motor.cerrar();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("admite las variantes locales sin censura y las de programar, sin aceptar rutas", () => {
    for (const modelo of ["lms:qwen4-35b-a3b-abliterated-ud", "lms:gemma-4-26b-uncensored-heretic", "gguf:DeepSeek-V4.1-Flash-1214-abliterated.gguf", "gguf:Qwen4-35B-A3B-Fable-5-Coding.gguf"]) {
      expect(sirveParaCodigo(modelo)).toBe(true);
      expect(esModeloDeEstaPc(modelo)).toBe(true);
      expect(ladoDe(modelo)).toBe("libre");
      expect(PedidoCambio.parse({ modo: "cambiar", repo: "geeper", pedido: "prueba", modelo }).modelo).toBe(modelo);
    }
    expect(sirveParaCodigo("gguf:../otro-abliterated.gguf")).toBe(false);
  });

  it("Nemotron y los capaces de esta PC sí; los muy chicos y los desconocidos no", () => {
    for (const id of ["nemotron-ultra", "basalt:qwen4", "lms:qwen4-35b-a3b", "lms:openai/gpt-oss-20b", "magnitude:qwen3.8-flash-next"]) {
      expect(sirveParaCodigo(id), id).toBe(true);
      expect(ladoDe(id)).toBe("libre");
      expect(PedidoCambio.parse({ modo: "cambiar", repo: "geeper", pedido: "arregla", modelo: id }).modelo).toBe(id);
    }
    for (const id of ["lms:gemma-4-e4b-it", "gguf:x.gguf", "claude:opus"]) expect(sirveParaCodigo(id), id).toBe(false);
    expect(ladoDe("opus")).toBe("claude");
    expect(ladoDe("chatgpt:auto")).toBe("chatgpt");
    expect(() => PedidoCambio.parse({ modo: "cambiar", repo: "geeper", pedido: "arregla", modelo: 'lms:x" -c y' })).toThrow();
  });
});

describe("traducción de Codex a chat y de vuelta", () => {
  it("junta las instrucciones al principio y empareja cada herramienta con su salida", () => {
    const m = aMensajes({ input: [
      { type: "message", role: "developer", content: [{ type: "input_text", text: "reglas" }] },
      { type: "message", role: "user", content: [{ type: "input_text", text: "arregla" }] },
      { type: "reasoning" },
      { type: "message", role: "assistant", content: [{ type: "output_text", text: "voy" }] },
      { type: "function_call", name: "exec_command", arguments: '{"cmd":"ls"}', call_id: "a" },
      { type: "function_call", name: "exec_command", arguments: '{"cmd":', call_id: "b" },
      { type: "function_call_output", call_id: "a", output: "x.js" },
      { type: "function_call_output", call_id: "b", output: "" },
      { type: "message", role: "developer", content: "otra regla" },
    ] });
    expect(m.map((x) => x.role)).toEqual(["system", "user", "assistant", "tool", "tool", "user"]);
    expect(m[2]!.tool_calls!.map((c) => [c.id, c.function.arguments])).toEqual([["a", '{"cmd":"ls"}'], ["b", "{}"]]);
    expect(m[4]).toMatchObject({ tool_call_id: "b", content: "(sin salida)" });
  });
  it("sólo pasa las herramientas de terminal", () => {
    expect(aHerramientas({ tools: [{ type: "function", name: "exec_command" }, { type: "function", name: "view_image" }, { type: "namespace", name: "goals" }] }).map((h) => h.function.name)).toEqual(["exec_command"]);
  });
  it("para usar un programa pasa sus herramientas y las dos últimas capturas", () => {
    const grupo = [{ type: "function", name: "exec_command" }, { type: "namespace", name: "mcp__pantalla", tools: [{ type: "function", name: "mirar" }] }, { type: "namespace", name: "goals", tools: [{ type: "function", name: "get_goal" }] }];
    expect(aHerramientas({ tools: grupo }, true).map((h) => h.function.name)).toEqual(["mcp__pantalla__mirar"]);
    const vuelta = (n: number) => [
      { type: "function_call", name: "mirar", namespace: "mcp__pantalla", arguments: "{}", call_id: `c${n}` },
      { type: "function_call_output", call_id: `c${n}`, output: [{ type: "input_text", text: `p${n}` }, { type: "input_image", image_url: `data:${n}` }] },
    ];
    const [a, b] = [vuelta(2), vuelta(3)];
    // Dos llamadas en la misma tanda: las imágenes van después de las dos respuestas.
    const m = aMensajesConVista({ input: [...vuelta(1), a[0]!, b[0]!, a[1]!, b[1]!] });
    expect(m.map((x) => x.role)).toEqual(["assistant", "tool", "assistant", "tool", "tool", "user", "user"]);
    expect((m[0] as { tool_calls: { function: { name: string } }[] }).tool_calls[0]!.function.name).toBe("mcp__pantalla__mirar");
    expect(JSON.stringify(m)).not.toContain("data:1");
    expect(m.slice(-2).map((x) => (x.content as { image_url?: { url: string } }[])[1]!.image_url!.url)).toEqual(["data:2", "data:3"]);
    expect(aEventos({ texto: "", llamadas: [{ id: "x", nombre: "mcp__pantalla__usar", argumentos: "{}" }], entrada: 1, salida: 1, cortada: false }, "r")[0]).toMatchObject({ item: { name: "usar", namespace: "mcp__pantalla" } });
  });
  it("lee la respuesta en pedazos o entera y la devuelve como eventos", () => {
    const sse = [
      { choices: [{ delta: { content: "<think>mmm</think>Miro" } }] },
      { choices: [{ delta: { tool_calls: [{ index: 0, id: "c1", function: { name: "exec_command", arguments: '{"cmd"' } }] } }] },
      { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: ':"ls"}' } }] }, finish_reason: "tool_calls" }] },
      { choices: [], usage: { prompt_tokens: 10, completion_tokens: 5 } },
    ].map((d) => `data: ${JSON.stringify(d)}\n\n`).join("") + "data: [DONE]\n";
    const r = leerRespuestaChat(sse);
    expect(r).toEqual({ texto: "Miro", llamadas: [{ id: "c1", nombre: "exec_command", argumentos: '{"cmd":"ls"}' }], entrada: 10, salida: 5, cortada: false });
    const ev = aEventos(r, "1");
    expect(ev.map((e) => e.type)).toEqual(["response.output_item.done", "response.output_item.done", "response.completed"]);
    expect(leerRespuestaChat(JSON.stringify({ choices: [{ message: { content: "hola" } }] })).texto).toBe("hola");
    expect(() => leerRespuestaChat('{"error":{"message":"mal"}}')).toThrow("mal");
  });
});

describe("el puente", () => {
  const motor = (respuestas: { estado: number; texto: string }[]) => {
    const visto = { pedidos: 0, cerrado: 0 };
    const m: MotorCodigo = {
      contexto: 1000, cuerpo: { model: "x" }, esperas: [1, 1],
      pedir: async () => respuestas[Math.min(visto.pedidos++, respuestas.length - 1)]!,
      cerrar: async () => void visto.cerrado++,
    };
    return { m, visto };
  };
  const bien = { estado: 200, texto: JSON.stringify({ choices: [{ message: { content: "listo" } }] }) };
  const pedir = async (m: MotorCodigo, clave?: string) => {
    const p = await abrirPuente(m);
    try {
      const r = await fetch(`${p.url}/responses`, { method: "POST", headers: { authorization: `Bearer ${clave ?? p.clave}` }, body: JSON.stringify({ input: "hola" }) });
      return { estado: r.status, texto: await r.text() };
    } finally {
      await Promise.all([p.cerrar(), p.cerrar()]);
    }
  };
  it("sin su clave no responde, y suelta el modelo una sola vez", async () => {
    const { m, visto } = motor([bien]);
    expect((await pedir(m, "otra")).estado).toBe(401);
    expect(visto).toEqual({ pedidos: 0, cerrado: 1 });
  });
  it("repite si el servicio está ocupado", async () => {
    const { m, visto } = motor([{ estado: 429, texto: "" }, bien]);
    expect((await pedir(m)).texto).toContain("listo");
    expect(visto.pedidos).toBe(2);
  });
  it("una clave mala no se repite y lo dice; si no cabe, Codex resume", async () => {
    const mala = motor([{ estado: 401, texto: "" }]);
    const r = await pedir(mala.m);
    expect(r.texto).toContain("response.failed");
    expect(r.texto).toContain("Elige otro abajo");
    expect(mala.visto.pedidos).toBe(1);
    expect((await pedir(motor([{ estado: 400, texto: "maximum context length is 8192" }]).m)).texto).toContain("context_length_exceeded");
  });
  it("la clave no va en los argumentos", () => {
    const a = argsPuente({ url: "http://127.0.0.1:1/v1", clave: "secreta", contexto: 5, cerrar: async () => {} }, "lms:openai/gpt-oss-20b").join(" ");
    expect(a).not.toContain("secreta");
    expect(a).toContain("--model lms-openai-gpt-oss-20b");
  });
});

describe("el menú entra siempre en la ventana", () => {
  const ventana = { ancho: 1100, alto: 750 };
  it("arriba si cabe; si no, del lado con más lugar y con el alto limitado", () => {
    expect(ubicarMenu({ top: 700, bottom: 730, right: 800 }, ventana, 500, false)).toMatchObject({ haciaAbajo: false, abajo: 58, izquierda: 480 });
    expect(ubicarMenu({ top: 610, bottom: 640, right: 800 }, ventana, 900, false)).toMatchObject({ haciaAbajo: false, maxAlto: 594 });
    expect(ubicarMenu({ top: 100, bottom: 130, right: 800 }, ventana, 500, false)).toMatchObject({ haciaAbajo: true, arriba: 138, maxAlto: 604 });
  });
  it("no se sale por los costados en un teléfono", () => {
    expect(ubicarMenu({ top: 600, bottom: 640, right: 120 }, { ancho: 300, alto: 700 }, 400, false)).toMatchObject({ ancho: 284, izquierda: 8 });
  });
});
