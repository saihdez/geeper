import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirTele, ajustesTele, bajarComprobado, borrarTele, CASA, type CasaTele, cerrarTele, crearAparato, descomprimir, EQUIPOS, ponerFreeMyTv, ponerHora, subirVolumen, abrirAjustes, teleAbierta, teleInstalada } from "@/lib/tele-emulador";

const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "geeper tele "));
afterAll(() => fs.rmSync(raiz, { recursive: true, force: true }));
const casa = (nombre: string): CasaTele => ({ ...CASA, dir: path.join(raiz, nombre), extra: [] });

describe("la tele que pone Geeper: lo que se baja", () => {
  it("todo viene de Google por https, con su huella fijada", () => {
    expect(Object.keys(EQUIPOS)).toEqual(["windows-x64", "linux-x64", "mac-arm64"]);
    for (const p of Object.values(EQUIPOS).flatMap((e) => e.paquetes)) {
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

describe("la tele que pone Geeper: el aparato", () => {
  it("una computadora de 8 GB le da menos memoria", () => {
    expect(ajustesTele(CASA, 8 * 2 ** 30, 8)).toContain("hw.ramSize=2048\n");
    expect(ajustesTele(CASA, 16 * 2 ** 30, 8)).toContain("hw.ramSize=3072\n");
  });

  it("cuenta como instalada sólo cuando el aparato quedó creado", async () => {
    const c = { ...casa("aparato"), abi: "arm64-v8a" };
    expect(teleInstalada(c)).toBe(false);
    await crearAparato(c);
    expect(teleInstalada(c)).toBe(true);
    expect(fs.readFileSync(path.join(c.dir, "avd", "geeper-tele.avd", "config.ini"), "utf8")).toContain("hw.cpu.arch=arm64\n");
  });
});

it("corre oculta y sin sonido propio: se ve y se oye en el navegador", () => {
  expect(CASA.extra).toEqual(["-no-window", "-no-audio", "-gpu", "host"]);
});

it("descomprime con lo que trae el sistema y conserva lo ejecutable", async () => {
  const { zipSync } = await import("fflate");
  const zip = path.join(raiz, "a b.zip");
  fs.writeFileSync(zip, zipSync({ "emulator/emulator": [new Uint8Array([1, 2]), { os: 3, attrs: 0o100755 << 16 }] }));
  const destino = path.join(raiz, "abierto aqui");
  await descomprimir(zip, destino);
  const f = path.join(destino, "emulator", "emulator");
  expect(fs.readFileSync(f)).toHaveLength(2);
  if (process.platform !== "win32") expect(fs.statSync(f).mode & 0o111).not.toBe(0);
});

// Emulador y adb de mentira: guiones de sh, con node atendiendo en el puerto de la tele.
describe.skipIf(process.platform === "win32")("la tele que pone Geeper: encender y apagar", () => {
  async function conGuiones(nombre: string, emulador: string) {
    const c = casa(nombre);
    await crearAparato(c);
    const poner = (ruta: string, cuerpo: string) => {
      const f = path.join(c.dir, "sdk", ruta);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, `#!/bin/sh\n${cuerpo}\n`, { mode: 0o755 });
    };
    poner("emulator/emulator", emulador);
    poner("platform-tools/adb", `D="${c.dir}"\ncase "$*" in *get-state) [ -e "$D/viva" ] && echo device;; *"echo aqui") [ -e "$D/viva" ] && [ ! -e "$D/atascada" ] && echo aqui;; *"emu kill") [ -e "$D/atascada" ] || rm -f "$D/viva";; esac`);
    fs.writeFileSync(path.join(c.dir, "inicio-listo"), "");
    return c;
  }
  const VIVE = `[ "$1" = -accel-check ] && exit 0
exec "${process.execPath}" -e 'const fs=require("fs"),v=process.env.ANDROID_AVD_HOME+"/../viva";require("net").createServer(s=>s.on("error",()=>{})).listen(5584,"127.0.0.1",()=>fs.writeFileSync(v,""));setInterval(()=>{if(fs.existsSync(v))global.y=1;else if(global.y)process.exit()},50)' -- "$@"`;

  it("enciende cuando Android responde, se apaga del todo y se puede borrar", async () => {
    const c = await conGuiones("anda", VIVE);
    // Dos clics seguidos no abren dos teles.
    expect(await Promise.all([abrirTele(c, 15_000), abrirTele(c, 15_000)])).toEqual([null, null]);
    expect(await teleAbierta()).toBe(true);
    expect(await cerrarTele(c)).toBe(true);
    expect(await teleAbierta()).toBe(false);
    expect(await borrarTele(c)).toBe(true);
    expect(fs.existsSync(c.dir)).toBe(false);
  }, 40_000);

  it("al apagarla espera a que el programa termine, no sólo a que cierre el puerto", async () => {
    const c = await conGuiones("lenta", VIVE.replace("process.exit()", "{global.y=0;s.close();setTimeout(()=>process.exit(),2000)}").replace('require("net")', 'const s=require("net")'));
    expect(await abrirTele(c, 15_000)).toBeNull();
    const pid = Number(fs.readFileSync(path.join(c.dir, "tele.pid"), "utf8"));
    expect(await cerrarTele(c)).toBe(true);
    expect(() => process.kill(pid, 0)).toThrow();
  }, 40_000);

  const pidDe = (c: CasaTele) => Number(fs.readFileSync(path.join(c.dir, "tele.pid"), "utf8"));

  it("si ya está abierta y contesta, no abre otra", async () => {
    const c = await conGuiones("abierta", VIVE);
    expect(await abrirTele(c, 15_000)).toBeNull();
    const pid = pidDe(c);
    expect(await abrirTele(c, 15_000)).toBeNull();
    expect(pidDe(c)).toBe(pid);
    expect(await cerrarTele(c)).toBe(true);
  }, 40_000);

  it("si quedó atascada, al encenderla la cierra y abre otra", async () => {
    const c = await conGuiones("atascada", VIVE);
    expect(await abrirTele(c, 15_000)).toBeNull();
    const pid = pidDe(c);
    fs.writeFileSync(path.join(c.dir, "atascada"), "");
    // La nueva arranca sana.
    const emulador = path.join(c.dir, "sdk", "emulator", "emulator");
    fs.writeFileSync(emulador, fs.readFileSync(emulador, "utf8").replace("#!/bin/sh\n", `#!/bin/sh\nrm -f "${c.dir}/atascada"\n`));
    expect(await abrirTele(c, 15_000)).toBeNull();
    expect(() => process.kill(pid, 0)).toThrow();
    expect(pidDe(c)).not.toBe(pid);
    expect(await cerrarTele(c)).toBe(true);
  }, 70_000);

  it("apagar una atascada la cierra de verdad, aunque su puerto ya no conteste", async () => {
    const c = await conGuiones("sin-puerto", VIVE.replace('fs.writeFileSync(v,""))', 'fs.writeFileSync(v,""));process.on("SIGUSR2",()=>s.close())').replace('require("net")', 'const s=require("net")'));
    expect(await abrirTele(c, 15_000)).toBeNull();
    const pid = pidDe(c);
    fs.writeFileSync(path.join(c.dir, "atascada"), "");
    process.kill(pid, "SIGUSR2");
    await expect.poll(teleAbierta).toBe(false);
    expect(await cerrarTele(c, 1000)).toBe(true);
    expect(() => process.kill(pid, 0)).toThrow();
  }, 40_000);

  it("no corta otro programa que ahora tenga el número de la tele", async () => {
    const c = await conGuiones("ajeno", VIVE);
    const ajeno = spawn(process.execPath, ["-e", "setInterval(()=>{},1000)"], { detached: true, stdio: "ignore" });
    try {
      fs.writeFileSync(path.join(c.dir, "tele.pid"), String(ajeno.pid));
      expect(await cerrarTele(c, 1000)).toBe(true);
      expect(() => process.kill(ajeno.pid!, 0)).not.toThrow();
    } finally { ajeno.kill("SIGKILL"); }
  }, 20_000);

  describe("Free My TV de inicio", () => {
    async function conAdb(nombre: string, inicio: string) {
      const c = await conGuiones(nombre, "exit 0");
      fs.rmSync(path.join(c.dir, "inicio-listo"));
      fs.writeFileSync(path.join(c.dir, "sdk", "platform-tools", "adb"), `#!/bin/sh\necho "$*" >> "${c.dir}/pedidos"\ncase "$*" in *boot_completed) echo 1;; *"pm path"*) echo package:/data/app/base.apk;; *set-home-activity*|*"volume --stream"*) ${inicio};; esac\n`, { mode: 0o755 });
      return { c, pedidos: () => fs.readFileSync(path.join(c.dir, "pedidos"), "utf8") };
    }

    it("la pone de inicio, apaga el de Google y lo guarda en el disco, una sola vez", async () => {
      const { c, pedidos } = await conAdb("inicio", "echo Success");
      await ponerFreeMyTv(c);
      expect(pedidos()).toMatch(/set-home-activity --user 0 io\.freemytv\/\.HomeActivity[\s\S]+disable-user --user 0 com\.google\.android\.apps\.tv\.launcherx[\s\S]+shell sync/);
      const antes = pedidos();
      await ponerFreeMyTv(c);
      expect(pedidos()).toBe(antes);
    });

    it("su reloj queda con la hora de esta computadora", async () => {
      const { c, pedidos } = await conAdb("hora", "echo Success");
      await ponerHora(c, 5000, "America/Costa_Rica");
      expect(pedidos()).toMatch(/auto_time_zone 0[\s\S]+set-timezone America\/Costa_Rica/);
      const antes = pedidos();
      await ponerHora(c, 5000, "x; reboot");
      expect(pedidos()).toBe(antes);
    });

    it("el botón de ajustes abre los de la tele", async () => {
      const { c, pedidos } = await conAdb("ajustes", "echo Success");
      expect(await abrirAjustes(c)).toEqual({ ok: true });
      expect(pedidos()).toContain("am start -a android.settings.SETTINGS");
    });

    it("su sonido va al máximo por dentro, y si ya lo está no toca nada", async () => {
      const bajo = await conAdb("volumen", 'echo "[V] volume is 12 in range [0..15]"');
      await subirVolumen(bajo.c);
      expect(bajo.pedidos()).toMatch(/keyevent 24 24 24\s*$/);
      const alto = await conAdb("volumen-alto", 'echo "[V] volume is 15 in range [0..15]"');
      await subirVolumen(alto.c);
      expect(alto.pedidos()).not.toContain("keyevent");
    });

    it("si no se pudo poner, no apaga el de Google y lo intenta la próxima vez", async () => {
      const { c, pedidos } = await conAdb("sin-inicio", "echo Error");
      await expect(ponerFreeMyTv(c)).rejects.toThrow("Error");
      expect(pedidos()).not.toContain("disable-user");
      expect(fs.existsSync(path.join(c.dir, "inicio-listo"))).toBe(false);
    });
  });

  it("si la tarjeta de video no sirve, la enciende sin ella", async () => {
    const c = { ...(await conGuiones("sin-tarjeta", `case "$*" in *"-gpu host"*) exit 1;; esac\n${VIVE}`)), extra: ["-gpu", "host"] };
    expect(await abrirTele(c, 15_000)).toBeNull();
    expect(await cerrarTele(c)).toBe(true);
  }, 40_000);

  it("si el emulador se cierra solo, lo dice enseguida", async () => {
    const c = await conGuiones("falla", '[ "$1" = -accel-check ] && exit 0\necho sin memoria; exit 1');
    const antes = Date.now();
    expect(await abrirTele(c, 20_000)).toBe("fallo");
    expect(Date.now() - antes).toBeLessThan(10_000);
    expect(fs.readFileSync(path.join(c.dir, "tele.log"), "utf8")).toContain("sin memoria");
  }, 30_000);

  it("si el sistema decía que podía virtualizar y al arrancar no pudo, lo explica igual", async () => {
    const c = await conGuiones("a-medias", '[ "$1" = -accel-check ] && exit 0\necho "qemu: failed to initialize WHPX: Invalid argument"; exit 1');
    expect(await abrirTele(c, 20_000)).toBe("virtualizacion");
  }, 30_000);

  it.skipIf(process.platform === "darwin")("sin virtualización lo dice antes de intentar abrirla", async () => {
    const c = await conGuiones("sin-kvm", "exit 8");
    expect(await abrirTele(c, 20_000)).toBe("virtualizacion");
    expect(fs.existsSync(path.join(c.dir, "tele.log"))).toBe(false);
  });
});
