import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ajustesTele, apagarEnMac, bajarComprobado, CASA, type CasaTele, crearAparato, encendidaEnMac, encenderEnMac, instaladaEnMac, PAQUETES } from "@/lib/tele-mac";

const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "geeper tele "));
afterAll(() => fs.rmSync(raiz, { recursive: true, force: true }));
const casa = (nombre: string): CasaTele => ({ ...CASA, dir: path.join(raiz, nombre), extra: [] });

describe("la tele en Mac: lo que se baja", () => {
  it("todo viene de Google por https, con su huella fijada", () => {
    for (const p of PAQUETES) {
      expect(p.url).toMatch(/^https:\/\/dl\.google\.com\/android\/repository\/.+\.zip$/);
      expect(p.sha256).toMatch(/^[a-f0-9]{64}$/);
    }
  });

  describe("comprobar la descarga", () => {
    const contenido = Buffer.from("la tele");
    const sha256 = createHash("sha256").update(contenido).digest("hex");
    let pedidos = 0;
    let base = "";
    const servidor = http.createServer((req, res) => {
      pedidos++;
      if (req.url === "/falta") return void res.writeHead(404).end();
      res.end(contenido);
    });
    beforeAll(async () => {
      await new Promise<void>((r) => servidor.listen(0, "127.0.0.1", r));
      base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
    });
    afterAll(() => { servidor.close(); });

    it("guarda el archivo y cuenta lo que baja", async () => {
      const avance: number[] = [];
      await bajarComprobado({ url: `${base}/tele`, sha256 }, path.join(raiz, "bien"), (b) => avance.push(b));
      expect(fs.readFileSync(path.join(raiz, "bien"), "utf8")).toBe("la tele");
      expect(avance.at(-1)).toBe(contenido.length);
    });

    it("un archivo distinto no se acepta ni se vuelve a pedir", async () => {
      pedidos = 0;
      await expect(bajarComprobado({ url: `${base}/tele`, sha256: "0".repeat(64) }, path.join(raiz, "otro"))).rejects.toMatchObject({ motivo: "archivo" });
      expect(pedidos).toBe(1);
    });

    it("si no se puede bajar, dice que fue la red", async () => {
      await expect(bajarComprobado({ url: `${base}/falta`, sha256 }, path.join(raiz, "falta"), undefined, 1)).rejects.toMatchObject({ motivo: "red" });
    });
  });
});

describe("la tele en Mac: el aparato", () => {
  it("una Mac de 8 GB le da menos memoria", () => {
    expect(ajustesTele(CASA, 8 * 2 ** 30, 8)).toContain("hw.ramSize=2048\n");
    expect(ajustesTele(CASA, 16 * 2 ** 30, 8)).toContain("hw.ramSize=3072\n");
  });

  it("cuenta como instalada sólo cuando el aparato quedó creado", async () => {
    const c = casa("aparato");
    expect(instaladaEnMac(c)).toBe(false);
    await crearAparato(c);
    expect(instaladaEnMac(c)).toBe(true);
    expect(fs.readFileSync(path.join(c.dir, "avd", "geeper-tele.avd", "config.ini"), "utf8")).toContain("hw.cpu.arch=arm64\n");
  });
});

// Emulador y adb de mentira: guiones de sh.
describe.skipIf(process.platform === "win32")("la tele en Mac: encender y apagar", () => {
  async function conGuiones(nombre: string, emulador: string) {
    const c = casa(nombre);
    await crearAparato(c);
    const poner = (ruta: string, cuerpo: string) => {
      fs.mkdirSync(path.dirname(path.join(c.dir, "sdk", ruta)), { recursive: true });
      fs.writeFileSync(path.join(c.dir, "sdk", ruta), `#!/bin/sh\n${cuerpo}\n`, { mode: 0o755 });
    };
    poner("emulator/emulator", emulador);
    poner("platform-tools/adb", `D="${c.dir}"\ncase "$*" in *get-state) [ -e "$D/viva" ] && echo device;; *"emu kill") rm -f "$D/viva";; esac`);
    fs.writeFileSync(path.join(c.dir, "free-my-tv"), "");
    return c;
  }

  it("enciende cuando Android responde y se apaga del todo", async () => {
    const c = await conGuiones("anda", 'touch "$ANDROID_AVD_HOME/../viva"; while [ -e "$ANDROID_AVD_HOME/../viva" ]; do sleep 0.1; done');
    expect(await encenderEnMac(c, 10_000)).toBe(true);
    expect(await encendidaEnMac()).toBe(true);
    expect(await apagarEnMac(c)).toBe(true);
    expect(await encendidaEnMac()).toBe(false);
  }, 30_000);

  it("si el emulador se cierra solo, lo dice enseguida", async () => {
    const c = await conGuiones("falla", "echo sin memoria; exit 1");
    const antes = Date.now();
    expect(await encenderEnMac(c, 20_000)).toBe(false);
    expect(Date.now() - antes).toBeLessThan(10_000);
    expect(fs.readFileSync(path.join(c.dir, "tele.log"), "utf8")).toContain("sin memoria");
  }, 30_000);
});
