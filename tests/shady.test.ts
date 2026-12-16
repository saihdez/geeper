import { describe, expect, it } from "vitest";
import { argsClaude, leerEventoClaude, motorElegido, Pedido, promptCharla } from "@/lib/shady/texto";

describe("ShadyAI", () => {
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
      { tipo: "herramienta", texto: "Corre: pnpm test" },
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
