import { describe, expect, it } from "vitest";
import { contextoCodex } from "@/servicios/chatgpt-texto";
import { instruccionesPc, pedidoDesdeCharla, REPO_PC } from "@/servicios/shady/pc";
import { argsClaude, argsCodex, mcpParaTareas, ayudantesEnLinea, leerEventoClaude, motorElegido, Pedido, promptCharla } from "@/servicios/shady/texto";

describe("ShadyAI", () => {
  it("cada modo de trabajo llega a Claude Code y a Codex", () => {
    const modo = (permisos?: "edits" | "auto" | "manual" | "plan") => {
      const a = argsClaude({ pedido: "x", rama: "r", modelo: "fable", permisos, nueva: true });
      return a[a.indexOf("--permission-mode") + 1];
    };
    expect([modo(), modo("edits"), modo("auto"), modo("manual"), modo("plan")]).toEqual(["acceptEdits", "acceptEdits", "auto", "manual", "plan"]);
    expect(argsClaude({ pedido: "x", rama: "r", modelo: "fable", nueva: true }).join(" ")).toContain("--model fable");
    expect(argsCodex({ modelo: [], sinHerramientas: [], soloLeer: true }).join(" ")).toContain('sandbox_mode="read-only"');
    expect(argsCodex({ modelo: [], sinHerramientas: [] }).join(" ")).toContain('sandbox_mode="workspace-write"');
    expect(Pedido.parse({ modo: "cambiar", repo: "geeper", pedido: "algo", permisos: "plan" })).toMatchObject({ permisos: "plan" });
    expect(() => Pedido.parse({ modo: "cambiar", repo: "geeper", pedido: "algo", permisos: "bypass" })).toThrow();
  });

  it("el modo rápido y Ultracode se piden sólo para esa sesión", () => {
    const a = argsClaude({ pedido: "x", rama: "r", modelo: "opus", rapido: true, ultracode: true, nueva: true });
    expect(JSON.parse(a[a.indexOf("--settings") + 1]!)).toEqual({ fastMode: true, ultracode: true });
    expect(argsClaude({ pedido: "x", rama: "r", modelo: "opus", nueva: true })).not.toContain("--settings");
    expect(contextoCodex({ rapido: true }, "/tmp").join(" ")).toContain('service_tier="fast"');
    expect(contextoCodex({}, "/tmp")).toEqual([]);
  });

  it("cuenta los ayudantes que empiezan y terminan", () => {
    const empieza = JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", name: "Agent", id: "a1" }, { type: "tool_use", name: "Read", id: "r1" }] } });
    const termina = JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", tool_use_id: "a1" }] } });
    expect(ayudantesEnLinea(empieza)).toEqual({ empiezan: ["a1"], terminan: [] });
    expect(ayudantesEnLinea(termina)).toEqual({ empiezan: [], terminan: ["a1"] });
    expect(ayudantesEnLinea("no es json")).toEqual({ empiezan: [], terminan: [] });
  });

  it("el comienzo de una tarea es igual en todas (se reusa del caché)", () => {
    const a = argsClaude({ pedido: "x", rama: "shady/aaa", modelo: "auto", sesion: "s", nueva: true });
    const b = argsClaude({ pedido: "x", rama: "shady/bbb", modelo: "auto", sesion: "s", nueva: true });
    expect(a).toContain("--exclude-dynamic-system-prompt-sections");
    expect(a).toEqual(b);
  });

  it("las tareas dejan fuera los conectores que no sirven para código", () => {
    const c = mcpParaTareas({ rea: {}, nemotron: { a: 1 }, blender: {} }, undefined, { propio: {}, sculta: {} });
    expect(Object.keys(c.mcpServers).sort()).toEqual(["nemotron", "propio"]);
    const a = argsClaude({ pedido: "x", rama: "r", modelo: "auto", nueva: true, mcp: "/m.json" });
    expect(a.join(" ")).toContain("--strict-mcp-config --mcp-config /m.json --permission-mode");
    expect(argsClaude({ pedido: "x", rama: "r", modelo: "auto", nueva: true })).not.toContain("--strict-mcp-config");
  });

  it("la charla acepta los modelos de Magnitude", () => {
    for (const motor of ["magnitude:auto", "magnitude:qwen3.8-flash-next"]) expect(Pedido.parse({ modo: "charlar", motor, mensajes: [{ rol: "persona", texto: "hola" }] }).modo).toBe("charlar");
    expect(() => Pedido.parse({ modo: "charlar", motor: "magnitude:", mensajes: [{ rol: "persona", texto: "hola" }] })).toThrow();
  });

  it("una tarea en la PC lleva sus propias instrucciones", () => {
    const a = argsClaude({ pedido: "x", rama: "", modelo: "auto", nueva: true, instrucciones: instruccionesPc() });
    expect(a[a.indexOf("--append-system-prompt") + 1]).toContain("directamente en la PC");
    expect(a[a.indexOf("--append-system-prompt") + 1]).toContain("Sin sudo");
  });

  it("«Hazlo» arma el pedido con lo último que pediste y lo que respondió ShadyAI", () => {
    const p = pedidoDesdeCharla([{ rol: "persona", texto: "hola" }, { rol: "ia", texto: "hola" }, { rol: "persona", texto: "instala Free My TV" }, { rol: "ia", texto: "<think>a ver</think>1. Bajar el repo" }]);
    expect(p).toMatch(/^instala Free My TV/);
    expect(p).toContain("1. Bajar el repo");
    expect(p).not.toContain("a ver");
    expect(pedidoDesdeCharla([{ rol: "persona", texto: "x".repeat(9000) }]).length).toBe(8000);
    expect(REPO_PC).toMatch(/^[a-z][a-z0-9-]{0,40}$/);
  });

  it("Claude Code nunca sube, no reescribe historia ni lee secretos", () => {
    const a = argsClaude({ pedido: "x", rama: "shady/abc123", modelo: "auto", sesion: "s", nueva: true });
    const prohibido = a.slice(a.indexOf("--disallowedTools") + 1, a.indexOf("--append-system-prompt"));
    for (const p of ["Bash(git push:*)", "Bash(git reset:*)", "Bash(git stash:*)", "Read(**/.env*)", "Bash(sudo:*)"]) expect(prohibido).toContain(p);
    expect(a).toContain("acceptEdits");
    expect(a.slice(-2)).toEqual(["--session-id", "s"]);
    expect(argsClaude({ pedido: "x", rama: "r", modelo: "opus", sesion: "s", nueva: false }).join(" ")).toMatch(/--model opus --resume s$/);
  });

  it("valida el nivel y las imágenes de una tarea y mantiene el pedido fuera de los argumentos", () => {
    const imagen = { tipo: "image/png", datos: "iVBORw==" };
    const tarea = { modo: "cambiar", repo: "geeper", pedido: "arregla esto", nivel: "high", imagenes: [imagen] };
    expect(Pedido.parse(tarea)).toMatchObject(tarea);
    expect(Pedido.safeParse({ ...tarea, nivel: "otro" }).success).toBe(false);
    expect(Pedido.safeParse({ ...tarea, imagenes: Array(4).fill(imagen) }).success).toBe(false);
    expect(Pedido.safeParse({ ...tarea, imagenes: [{ ...imagen, tipo: "image/svg+xml" }] }).success).toBe(false);
    const args = argsClaude({ pedido: tarea.pedido, nivel: "high", imagenes: [{ tipo: "image/png", datos: imagen.datos }], rama: "r", modelo: "opus", nueva: true });
    expect(args).toContain("--input-format");
    expect(args).toContain("high");
    expect(args).not.toContain(tarea.pedido);
  });

  it("lee los eventos de Claude Code en pasos simples", () => {
    const asistente = JSON.stringify({ type: "assistant", message: { content: [{ type: "text", text: "Miro el código" }, { type: "tool_use", name: "Bash", input: { command: "pnpm test" } }, { type: "tool_use", name: "Edit", input: { file_path: "src/a.ts" } }] } });
    expect(leerEventoClaude(asistente)).toEqual([
      { tipo: "texto", texto: "Miro el código" },
      { tipo: "herramienta", texto: "Corre: pnpm test", comando: "pnpm test" },
      { tipo: "herramienta", texto: "Cambia src/a.ts" },
    ]);
    expect(leerEventoClaude(JSON.stringify({ type: "result", result: "Listo", is_error: false }))).toEqual([{ tipo: "fin", texto: "Listo" }]);
    expect(leerEventoClaude(JSON.stringify({ type: "result", is_error: true }))[0]?.tipo).toBe("error");
    expect(leerEventoClaude("no es json")).toEqual([]);
  });

  it("«automático» usa Nemotron Ultra si hay clave y si no la IA local", () => {
    expect(motorElegido("auto", true)).toBe("nemotron-ultra");
    expect(motorElegido("auto", false)).toBe("local");
    expect(motorElegido("nemotron-lightning", false)).toBe("nemotron-lightning");
  });

  it("valida los pedidos y arma la conversación", () => {
    expect(() => Pedido.parse({ modo: "cambiar", repo: "../etc", pedido: "hola" })).toThrow();
    expect(Pedido.parse({ modo: "cambiar", repo: "farol", pedido: "arregla el login" })).toMatchObject({ modelo: "auto" });
    const { prompt } = promptCharla([{ rol: "persona", texto: "hola" }]);
    expect(prompt).toBe("Persona: hola\n\nShadyAI:");
  });
});
