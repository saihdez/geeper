import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "claude-"));
const registro = path.join(dir, "args.json");
const falso = path.join(dir, "claude");
// Claude Code de mentira: anota cómo lo llaman.
fs.writeFileSync(
  falso,
  `#!/usr/bin/env node
const fs = require("node:fs"), a = process.argv.slice(2);
if (a[0] === "auth") fs.writeFileSync(1, JSON.stringify({ loggedIn: true, authMethod: "claude.ai" }));
else { fs.writeFileSync(${JSON.stringify(registro)}, JSON.stringify({ a, clave: process.env.ANTHROPIC_API_KEY ?? null, pedido: fs.readFileSync(0, "utf8") })); fs.writeFileSync(1, JSON.stringify({ result: '{"ok":true}' })); }
`,
  { mode: 0o755 },
);
process.env.GEEPER_CLAUDE = falso;
process.env.ANTHROPIC_API_KEY = "no-debe-pasar";
const { preguntarClaude } = await import("@/lib/claude-texto");
const { opcionesDe, rutaDe } = await import("@/lib/modelos-ia");

describe.skipIf(process.platform === "win32")("Claude con la suscripción", () => {
  it("sólo escribe: sin herramientas y sin clave de API", async () => {
    expect(await preguntarClaude("hola", "sonnet")).toBe('{"ok":true}');
    const r = JSON.parse(fs.readFileSync(registro, "utf8")) as { a: string[]; clave: string | null; pedido: string };
    expect(r.a[r.a.indexOf("--tools") + 1]).toBe("");
    expect(r.a).toContain("--safe-mode");
    expect(r.clave).toBeNull();
    expect(r.pedido).toBe("hola");
  });

  it("envía la imagen a Claude por la entrada junto al texto", async () => {
    await preguntarClaude("describe", "sonnet", { nivel: "medium", imagenes: [{ tipo: "image/png", datos: "iVBORw==" }] });
    const r = JSON.parse(fs.readFileSync(registro, "utf8"));
    expect(r.a).toEqual(expect.arrayContaining(["--effort", "medium", "--input-format", "stream-json"]));
    expect(JSON.parse(r.pedido).message.content).toEqual([
      { type: "image", source: { type: "base64", media_type: "image/png", data: "iVBORw==" } },
      { type: "text", text: "describe" },
    ]);
  });

  it("se ofrece sólo donde se admite internet", async () => {
    expect((await opcionesDe("titulos")).map((o) => o.id)).toContain("claude:sonnet");
    expect((await opcionesDe("invitacion")).some((o) => o.id.startsWith("claude:"))).toBe(false);
    expect((await opcionesDe("traducir")).some((o) => o.id.startsWith("claude:"))).toBe(false);
    const base = { nube: "rapido" as const, ollama: "x" };
    expect(rutaDe("claude:opus", base)).toEqual({ claude: "opus", ollama: "x" });
    expect(rutaDe("claude:otro", base)).toEqual(base);
  });
});
