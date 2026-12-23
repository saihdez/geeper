import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "basalt-"));
const motor = path.join(dir, "basalt");
const config = path.join(dir, "config.json");
const reg = path.join(dir, "pedido.json");
fs.writeFileSync(config, "{}");
// Motor de mentira: contesta el estado y el chat, y anota el pedido.
fs.writeFileSync(
  motor,
  `#!/usr/bin/env node
const http = require("node:http"), fs = require("node:fs");
http.createServer((q, r) => {
  let c = "";
  q.on("data", (d) => (c += d));
  q.on("end", () => {
    if (q.url === "/v1/status") return r.end(JSON.stringify({ loaded: true }));
    fs.writeFileSync(${JSON.stringify(reg)}, c);
    r.end(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }));
  });
}).listen(Number(process.env.GEEPER_BASALT_PUERTO), "127.0.0.1");
`,
  { mode: 0o755 },
);
const puerto = await new Promise<number>((ok) => {
  const s = net.createServer().listen(0, "127.0.0.1", () => {
    const p = (s.address() as net.AddressInfo).port;
    s.close(() => ok(p));
  });
});
Object.assign(process.env, {
  GEEPER_BASALT_BIN: motor,
  GEEPER_BASALT_CONFIG: config,
  GEEPER_BASALT_PUERTO: String(puerto),
  GEEPER_BASALT_RAM_GB: "0",
  GEEPER_BASALT_VRAM_MIB: "0",
});
const m = await import("@/servicios/basalt-local");
const largo = "a".repeat(m.LARGO_PARA_BASALT);

beforeEach(() => {
  delete process.env.GEEPER_BASALT;
  fs.rmSync(reg, { force: true });
});

describe.skipIf(process.platform === "win32")("pedidos largos con basalt", () => {
  it("sólo va a basalt un pedido largo, con tiempo para cargar y sin apagarlo", () => {
    expect(m.usarBasalt(largo, 300_000)).toBe(true);
    expect(m.usarBasalt("corto", 300_000)).toBe(false);
    expect(m.usarBasalt(largo, 30_000)).toBe(false);
    process.env.GEEPER_BASALT = "siempre";
    expect(m.usarBasalt("corto", 300_000)).toBe(true);
    process.env.GEEPER_BASALT = "0";
    expect(m.usarBasalt(largo, 300_000)).toBe(false);
  });

  it("pide JSON sin razonamiento y cierra el motor", async () => {
    expect(await m.preguntarBasalt(largo, { timeout: 200_000 })).toBe('{"ok":true}');
    const pedido = JSON.parse(fs.readFileSync(reg, "utf8"));
    expect(pedido).toMatchObject({ response_format: { type: "json_object" }, reasoning_effort: "none", temperature: 0.6 });
    await expect(fetch(`http://127.0.0.1:${puerto}/v1/status`)).rejects.toThrow();
  });
});
