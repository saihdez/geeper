import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "codex-"));
const registro = path.join(dir, "args.json");
const falso = path.join(dir, "codex");
// Codex de mentira: anota cómo lo llaman y deja la respuesta donde se la piden.
fs.writeFileSync(
  falso,
  `#!/usr/bin/env node
const fs = require("node:fs"), a = process.argv.slice(2);
if (a[0] === "login") console.error("Logged in using ChatGPT");
else {
  fs.writeFileSync(${JSON.stringify(registro)}, JSON.stringify({ a, cwd: process.cwd(), clave: process.env.OPENAI_API_KEY ?? null, pedido: fs.readFileSync(0, "utf8") }));
  fs.writeFileSync(a[a.indexOf("--output-last-message") + 1], '{"ok":true}');
}
`,
  { mode: 0o755 },
);
process.env.GEEPER_CHATGPT = falso;
process.env.GEEPER_CLAUDE = "0";
process.env.OPENAI_API_KEY = "no-debe-pasar";
process.env.GEEPER_CHATGPT_MODELOS = "gpt-prueba, mal nombre";
const { preguntarChatgpt, argumentosCodex } = await import("@/lib/chatgpt-texto");
const { opcionesDe, rutaDe } = await import("@/lib/modelos-ia");

describe.skipIf(process.platform === "win32")("ChatGPT con la suscripción", () => {
  it("sólo escribe: sin poder tocar nada, desde una carpeta vacía y sin clave de API", async () => {
    expect(await preguntarChatgpt("hola", "rapido", { sistema: "sé breve" })).toBe('{"ok":true}');
    const r = JSON.parse(fs.readFileSync(registro, "utf8")) as { a: string[]; cwd: string; clave: string | null; pedido: string };
    expect(r.a[0]).toBe("exec");
    expect(r.a[r.a.indexOf("--sandbox") + 1]).toBe("read-only");
    expect(r.a).toContain('model_reasoning_effort="low"');
    expect(r.a).toContain("mcp_servers={}");
    expect(r.clave).toBeNull();
    expect(r.pedido).toContain("sé breve");
    expect(r.pedido.endsWith("hola")).toBe(true);
    expect(fs.existsSync(r.cwd)).toBe(false);
  });

  it("«auto» usa el modelo de Codex y un modelo concreto va con --model", () => {
    expect(argumentosCodex("auto", "/x")).not.toContain("--model");
    const a = argumentosCodex("gpt-prueba", "/x");
    expect(a[a.indexOf("--model") + 1]).toBe("gpt-prueba");
  });

  it("se ofrece sólo donde se admite internet", async () => {
    const ids = (await opcionesDe("titulos")).map((o) => o.id);
    expect(ids).toEqual(expect.arrayContaining(["chatgpt:auto", "chatgpt:pensar", "chatgpt:gpt-prueba"]));
    expect(ids.some((i) => i.includes("mal nombre"))).toBe(false);
    expect((await opcionesDe("invitacion")).some((o) => o.id.startsWith("chatgpt:"))).toBe(false);
    expect((await opcionesDe("traducir")).some((o) => o.id.startsWith("chatgpt:"))).toBe(false);
    const base = { nube: "rapido" as const, ollama: "x" };
    expect(rutaDe("chatgpt:pensar", base)).toEqual({ chatgpt: "pensar", ollama: "x" });
    expect(rutaDe("chatgpt:otro", base)).toEqual(base);
  });
});
