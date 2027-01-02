import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "codex-"));
const registro = path.join(dir, "args.json");
const falso = path.join(dir, "codex");
const catalogo = {
  models: [
    { slug: "gpt-b", display_name: "GPT-B", visibility: "list", priority: 2 },
    { slug: "gpt-a", display_name: "GPT-A", visibility: "list", priority: 1 },
    { slug: "oculto", display_name: "Oculto", visibility: "hide", priority: 0 },
  ],
};
// Codex de mentira: anota cómo lo llaman y deja la respuesta donde se la piden.
fs.writeFileSync(
  falso,
  `#!/usr/bin/env node
const fs = require("node:fs"), a = process.argv.slice(2);
if (a[0] === "login") fs.writeFileSync(2, "Logged in using ChatGPT");
else if (a[0] === "debug") fs.writeFileSync(1, ${JSON.stringify(JSON.stringify(catalogo))});
else {
  fs.writeFileSync(${JSON.stringify(registro)}, JSON.stringify({ a, imagen: a.includes("--image") ? fs.readFileSync(a[a.indexOf("--image") + 1], "base64") : null, cwd: process.cwd(), clave: process.env.OPENAI_API_KEY ?? null, pedido: fs.readFileSync(0, "utf8") }));
  fs.writeFileSync(a[a.indexOf("--output-last-message") + 1], '{"ok":true}');
}
`,
  { mode: 0o755 },
);
process.env.GEEPER_CHATGPT = falso;
process.env.GEEPER_CLAUDE = "0";
process.env.OPENAI_API_KEY = "no-debe-pasar";
const { preguntarChatgpt, argumentosCodex, leerCatalogo, leerEventoCodex, sinHerramientasCodex } = await import("@/servicios/chatgpt-texto");
const { opcionesDe, rutaDe } = await import("@/servicios/modelos-ia");
const { argsCodex, PedidoCambio, PedidoCharla } = await import("@/servicios/shady/texto");
const { argsChatCodex, mcpCodex } = await import("@/lib/programa-chat-texto");

describe.skipIf(process.platform === "win32")("ChatGPT con la suscripción", () => {
  it("sólo escribe: sin herramientas, sin la configuración de la persona, desde una carpeta vacía y sin clave de API", async () => {
    expect(await preguntarChatgpt("hola", "gpt-a", { sistema: "sé breve" })).toBe('{"ok":true}');
    const r = JSON.parse(fs.readFileSync(registro, "utf8")) as { a: string[]; cwd: string; clave: string | null; pedido: string };
    expect(r.a[0]).toBe("exec");
    expect(r.a[r.a.indexOf("--sandbox") + 1]).toBe("read-only");
    expect(r.a).toEqual(expect.arrayContaining(["--ignore-user-config", "--ephemeral", "shell_tool", "computer_use"]));
    expect(r.a[r.a.indexOf("--model") + 1]).toBe("gpt-a");
    expect(r.clave).toBeNull();
    expect(r.pedido).toContain("sé breve");
    expect(r.pedido.endsWith("hola")).toBe(true);
    expect(fs.existsSync(r.cwd)).toBe(false);
  });

  it("pasa el nivel y la captura a Codex y elimina la carpeta al terminar", async () => {
    await preguntarChatgpt("describe", "gpt-a", { nivel: "high", imagenes: [{ tipo: "image/png", datos: "iVBORw==" }] });
    const r = JSON.parse(fs.readFileSync(registro, "utf8"));
    expect(r.a).toContain('model_reasoning_effort="high"');
    expect(r.imagen).toBe("iVBORw==");
    expect(fs.existsSync(r.cwd)).toBe(false);
  });

  it("«auto» deja el modelo de Codex", () => {
    expect(argumentosCodex("auto", "/x")).not.toContain("--model");
  });

  it("el catálogo ofrece sólo los modelos visibles, en el orden de Codex", () => {
    expect(leerCatalogo(JSON.stringify(catalogo)).map((m) => m.slug)).toEqual(["gpt-a", "gpt-b"]);
    expect(leerCatalogo("no es json")).toEqual([]);
  });

  it("se ofrece sólo donde se admite internet, y en el asistente de programas", async () => {
    const ids = (await opcionesDe("titulos")).map((o) => o.id);
    expect(ids).toEqual(expect.arrayContaining(["chatgpt:auto", "chatgpt:gpt-a", "chatgpt:gpt-b"]));
    expect(ids).not.toContain("chatgpt:oculto");
    expect((await opcionesDe("programa-chat")).map((o) => o.id)).toContain("chatgpt:gpt-a");
    expect((await opcionesDe("invitacion")).some((o) => o.id.startsWith("chatgpt:"))).toBe(false);
    expect((await opcionesDe("traducir")).some((o) => o.id.startsWith("chatgpt:"))).toBe(false);
    const base = { nube: "rapido" as const, ollama: "x" };
    expect(rutaDe("chatgpt:gpt-a", base)).toEqual({ chatgpt: "gpt-a", ollama: "x" });
    expect(rutaDe("chatgpt:../mal", base)).toEqual(base);
  });

  it("lee los pasos de `codex exec --json`", () => {
    expect(leerEventoCodex('{"type":"thread.started","thread_id":"abc"}')).toEqual({ eventos: [], hilo: "abc" });
    expect(leerEventoCodex('{"type":"item.completed","item":{"type":"agent_message","text":" Listo "}}').eventos).toEqual([{ tipo: "texto", texto: "Listo" }]);
    expect(leerEventoCodex('{"type":"item.completed","item":{"type":"command_execution","command":"pnpm test"}}').eventos[0]?.texto).toBe("Corre: pnpm test");
    expect(leerEventoCodex('{"type":"turn.failed","error":{"message":"sin cuota"}}').eventos).toEqual([{ tipo: "error", texto: "sin cuota" }]);
    expect(leerEventoCodex("basura").eventos).toEqual([]);
  });

  it("ShadyAI: charla y cambios con ChatGPT; Codex cambia repos con terminal pero sin red ni conectores", () => {
    expect(PedidoCharla.parse({ modo: "charlar", motor: "chatgpt:gpt-a", mensajes: [{ rol: "persona", texto: "hola" }] }).motor).toBe("chatgpt:gpt-a");
    expect(PedidoCambio.parse({ modo: "cambiar", repo: "geeper", modelo: "chatgpt:auto", pedido: "arregla" }).modelo).toBe("chatgpt:auto");
    expect(() => PedidoCambio.parse({ modo: "cambiar", repo: "geeper", modelo: "chatgpt:$(rm)", pedido: "arregla" })).toThrow();
    const a = argsCodex({ modelo: [], sinHerramientas: sinHerramientasCodex({ terminal: true }), hilo: "h1" });
    expect(a.slice(0, 2)).toEqual(["exec", "resume"]);
    expect(a).toContain('sandbox_mode="workspace-write"');
    expect(a).not.toContain("shell_tool");
    expect(a).toContain("plugins");
    expect(a.slice(-2)).toEqual(["h1", "-"]);
    const imagen = { modelo: ["--image", "foto.png"], sinHerramientas: [] };
    expect(argsCodex(imagen).slice(-3)).toEqual(["foto.png", "--", "-"]);
    expect(argsCodex({ ...imagen, hilo: "h1" }).slice(-4)).toEqual(["foto.png", "--", "h1", "-"]);
  });

  it("asistente de programas: sólo las herramientas del programa, sin terminal", () => {
    const a = argsChatCodex({ mcp: mcpCodex("programa", "/bin/app-cli", ["mcp", "--bridge", "127.0.0.1:9"]), sinHerramientas: sinHerramientasCodex(), modelo: [] });
    expect(a).toContain('sandbox_mode="read-only"');
    expect(a).toContain("shell_tool");
    expect(a).toContain('mcp_servers.programa.command="/bin/app-cli"');
    expect(a).toContain('mcp_servers.programa.args=["mcp","--bridge","127.0.0.1:9"]');
    expect(a).not.toContain("resume");
  });
});
