import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/sistema/nemotron/route";
import { claveNvidia, guardarClaveNvidia } from "@/servicios/nemotron";

const BUENA = "nvapi-buena-0123456789abcdefghij";
const MALA = "nvapi-mala-0123456789abcdefghijk";

let dir = "";
const pedido = (cuerpo: unknown) => new Request("http://x/api/sistema/nemotron", { method: "POST", body: JSON.stringify(cuerpo), headers: { "content-type": "application/json" } });
/** NVIDIA acepta sólo la clave BUENA. */
const nvidia = vi.fn(async (_u: unknown, init?: RequestInit) => {
  const ok = String(new Headers(init?.headers).get("authorization")).includes(BUENA);
  return ok
    ? new Response(JSON.stringify({ choices: [{ message: { content: "OK" }, finish_reason: "stop" }] }))
    : new Response("{}", { status: 401 });
});

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-nvidia-"));
  vi.stubEnv("GEEPER_NUBE", "");
  vi.stubEnv("GEEPER_NVIDIA_KEY", "");
  vi.stubEnv("GEEPER_CONFIG", path.join(dir, "config"));
  vi.stubEnv("HOME", dir); // sin la clave de desarrollo de esta PC
  vi.stubGlobal("fetch", nvidia);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("clave de NVIDIA en Configuración", () => {
  it("probar sin clave avisa que falta", async () => {
    const r = await POST(pedido({ probar: true }));
    expect(r.status).toBe(400);
  });

  it("guarda la primera clave y la prueba", async () => {
    expect((await POST(pedido({ clave: BUENA }))).status).toBe(200);
    expect(claveNvidia()).toEqual({ clave: BUENA, origen: "geeper" });
    expect((await POST(pedido({ probar: true }))).status).toBe(200);
  });

  it("si la clave nueva no sirve, se queda la anterior", async () => {
    guardarClaveNvidia(BUENA);
    const r = await POST(pedido({ clave: MALA }));
    expect(r.status).toBe(400);
    expect(claveNvidia()?.clave).toBe(BUENA);
  });

  it("una clave mala sin anterior no queda guardada", async () => {
    expect((await POST(pedido({ clave: MALA }))).status).toBe(400);
    expect(claveNvidia()).toBeNull();
  });
});
