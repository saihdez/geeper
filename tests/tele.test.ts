import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/tele/route";
import { apagarTele, encenderTele, estadoTele, hayTele, URL_TELE } from "@/lib/tele";

const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-tele-"));
function comando(cuerpo: string) {
  const ruta = path.join(carpeta, "tele");
  fs.writeFileSync(ruta, `#!/bin/sh\n${cuerpo}\n`, { mode: 0o755 });
  vi.stubEnv("GEEPER_TELE", ruta);
}
afterEach(() => vi.unstubAllEnvs());

describe.runIf(process.platform === "linux")("la tele virtual", () => {
  it("sin el comando de la tele no se menciona", () => {
    vi.stubEnv("GEEPER_TELE", path.join(carpeta, "no-existe"));
    expect(hayTele()).toBe(false);
  });

  it("da la dirección cuando la página responde, aunque Android siga arrancando", async () => {
    comando("sleep 1");
    let veces = 0;
    expect(await encenderTele(async () => ++veces > 1)).toEqual({ ok: true, url: URL_TELE });
  });

  it("dice si no encendió por memoria o por otra cosa", async () => {
    comando('echo "Hay poca memoria libre (900 MB)"; exit 1');
    expect(await encenderTele(async () => false)).toEqual({ ok: false, motivo: "memoria" });
    comando("exit 1");
    expect(await encenderTele(async () => false)).toEqual({ ok: false, motivo: "fallo" });
  });

  it("dice si está encendida y comprueba que se apagó", async () => {
    comando(`case "$1" in apagar) touch ${carpeta}/apagada;; estado) [ -e ${carpeta}/apagada ] && echo "tele: inactive · visor: active" || echo "tele: active · visor: active";; esac`);
    expect(await estadoTele()).toMatchObject({ instalada: true, encendida: true });
    expect(await apagarTele()).toMatchObject({ ok: true });
    expect(await estadoTele()).toMatchObject({ encendida: false });
    comando('[ "$1" = estado ] && echo "tele: active"');
    expect(await apagarTele()).toEqual({ ok: false, motivo: "fallo" });
  });

  it("desde otro equipo no se enciende", async () => {
    comando(`touch ${carpeta}/corrio`);
    const r = await POST(new Request("http://192.168.1.5:3300/api/tele", { method: "POST", headers: { host: "192.168.1.5:3300" }, body: '{"accion":"encender"}' }));
    expect(r.ok).toBe(false);
    expect(fs.existsSync(path.join(carpeta, "corrio"))).toBe(false);
  });
});
