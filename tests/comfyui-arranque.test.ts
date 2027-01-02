import { mkdirSync, mkdtempSync, renameSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

// gpu-solo falso: hace fila 5 s (como si la tarjeta estuviera ocupada), avisa «pausados» y corre el comando.
// La fila dura más que el plazo de arranque (4 s): si el plazo contara desde la fila, la prueba fallaría siempre;
// el plazo deja margen para que Node arranque aunque la PC esté cargada (la suite completa en paralelo).
const tmp = mkdtempSync(path.join(os.tmpdir(), "geeper-comfy-"));
mkdirSync(path.join(tmp, "bin"));
writeFileSync(path.join(tmp, "bin", "gpu-solo"), `#!/usr/bin/env bash\nsleep 5\necho "gpu-solo: pausados: ninguno" >&2\nexec "$@"\n`, { mode: 0o755 });
process.env.GEEPER_HERRAMIENTAS = tmp;
process.env.GEEPER_DATA = path.join(tmp, "datos");
const mpt = vi.hoisted(() => ({ pausarParaWan: vi.fn(async () => []), reanudarLuego: vi.fn() }));
vi.mock("@/lib/liberar-mpt", () => mpt);
const { argsMemoriaComfyui, arrancarComfyui, exigirComfyuiVivo } = await import("@/lib/comfyui");

// main.py falso (lo corre Node): responde /system_stats a los 200 ms de arrancar.
const dir = path.join(tmp, "ComfyUI");
mkdirSync(dir);
writeFileSync(
  path.join(dir, "main.py"),
  `const p = Number(process.argv[process.argv.indexOf("--port") + 1]);
setTimeout(() => require("node:http").createServer((q, r) => r.end("{}")).listen(p, "127.0.0.1"), 200);`,
);

describe.skipIf(process.platform === "win32")("arranque de ComfyUI (GPU-08)", () => {
  it("el plazo cuenta desde que gpu-solo tiene la tarjeta, no desde que hace fila", async () => {
    const puerto = 20_000 + Math.floor(Math.random() * 20_000);
    const srv = await arrancarComfyui({ puerto, gpuSolo: true, dir, python: process.execPath, arranqueMs: 4000 });
    try {
      expect(srv.url).toContain(String(puerto));
    } finally {
      await srv.detener();
    }
  }, 30_000);

  it("sin gpu-solo (la app y Geeper en vivo) pausa la IA de MPT y la devuelve al cerrar; el editor a mano, no", async () => {
    const solo = path.join(tmp, "bin", "gpu-solo");
    renameSync(solo, `${solo}.no`);
    mpt.pausarParaWan.mockClear();
    mpt.reanudarLuego.mockClear();
    try {
      const abrir = (gpuSolo?: false) => arrancarComfyui({ puerto: 20_000 + Math.floor(Math.random() * 20_000), gpuSolo, dir, python: process.execPath, arranqueMs: 15_000 });
      await (await abrir(false)).detener();
      expect(mpt.pausarParaWan).not.toHaveBeenCalled();
      const srv = await abrir();
      expect(mpt.pausarParaWan).toHaveBeenCalledOnce();
      await srv.detener();
      await vi.waitFor(() => expect(mpt.reanudarLuego).toHaveBeenCalledOnce(), 5000);
    } finally {
      renameSync(`${solo}.no`, solo);
    }
  }, 40_000);
});

describe("memoria RAM de ComfyUI", () => {
  const GB = 1024 ** 3;
  it("en Linux deja libre cerca del 30 %, por encima de donde earlyoom cierra programas", () => {
    expect(argsMemoriaComfyui(32 * GB, "linux")).toEqual(["--cache-ram", "10"]);
    expect(argsMemoriaComfyui(8 * GB, "linux")).toEqual(["--cache-ram", "4"]);
    expect(argsMemoriaComfyui(32 * GB, "win32")).toEqual([]);
  });

  it("si lo cerraron por falta de memoria lo dice en palabras simples, no «fetch failed»", () => {
    expect(() => exigirComfyuiVivo({ exitCode: null, signalCode: null })).not.toThrow();
    expect(() => exigirComfyuiVivo({ exitCode: null, signalCode: "SIGTERM" })).toThrow(/sin memoria RAM/);
    expect(() => exigirComfyuiVivo({ exitCode: 143, signalCode: null })).toThrow(/sin memoria RAM/);
    expect(() => exigirComfyuiVivo({ exitCode: 1, signalCode: null })).toThrow(/se cerró en medio/);
  });
});
