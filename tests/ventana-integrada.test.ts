import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { abrirPuente, entornoPantalla, lectorTramas, trama } from "@/lib/pantalla-virtual";

/** Un mensaje como los del navegador: enmascarado. */
function delNavegador(datos: Buffer, codigo = 2): Buffer {
  const t = trama(datos, codigo);
  const i = datos.length < 126 ? 2 : datos.length < 65536 ? 4 : 10;
  const cab = Buffer.from(t.subarray(0, i));
  cab[1]! |= 0x80;
  const m = Buffer.from([1, 2, 3, 4]);
  return Buffer.concat([cab, m, Buffer.from(datos.map((b, k) => b ^ m[k & 3]!))]);
}

describe("la pantalla de un programa: su entorno", () => {
  it("dibuja en su pantalla por software y nunca en el escritorio", () => {
    const env = entornoPantalla({ DISPLAY: ":0", WAYLAND_DISPLAY: "wayland-0", WAYLAND_SOCKET: "3", HOME: "/home/x", LD_LIBRARY_PATH: "/a" } as unknown as NodeJS.ProcessEnv, 42, "/t");
    expect(env).toMatchObject({ DISPLAY: ":42", HOME: "/home/x", LIBGL_ALWAYS_SOFTWARE: "1", LD_LIBRARY_PATH: "/t:/a" });
    expect(env.WAYLAND_DISPLAY).toBeUndefined();
    expect(env.WAYLAND_SOCKET).toBeUndefined();
  });
});

describe("los mensajes del navegador", () => {
  it("se leen de cualquier tamaño y aunque lleguen en trozos", () => {
    for (const n of [0, 5, 125, 126, 65535, 65536]) {
      const datos = Buffer.alloc(n, 7);
      const leer = lectorTramas();
      const todo = delNavegador(datos);
      expect(leer(todo.subarray(0, 1))).toEqual([]);
      const r = leer(todo.subarray(1))!;
      expect(r).toHaveLength(1);
      expect(r[0]!.datos.equals(datos)).toBe(true);
    }
  });
  it("rechaza los que vienen sin máscara o son enormes", () => {
    expect(lectorTramas()(trama(Buffer.from("hola")))).toBeNull();
    const enorme = Buffer.alloc(10);
    enorme[0] = 0x82;
    enorme[1] = 0xff;
    enorme.writeBigUInt64BE(BigInt(2 ** 40), 2);
    expect(lectorTramas()(enorme)).toBeNull();
  });
});

describe.runIf(process.platform !== "win32")("el puente de la vista", () => {
  it("pasa los datos en los dos sentidos y sólo a su propia página", async () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "geeper-puente-"));
    mkdirSync(path.join(dir, "core"));
    writeFileSync(path.join(dir, "core", "rfb.js"), "x");
    writeFileSync(path.join(dir, "secreto.js"), "no");
    const vnc = net.createServer((s) => void (s.write("RFB"), s.on("data", (d) => s.write(d)), s.on("error", () => {})));
    await new Promise<void>((ok) => void vnc.listen(path.join(dir, "v.sock"), ok));
    const p = await abrirPuente(path.join(dir, "v.sock"), dir);
    const base = `http://127.0.0.1:${p.puerto}`;
    const subir = (origin: string) =>
      new Promise<{ estado: number; s?: net.Socket }>((ok) => {
        const r = http.request(`${base}/ws`, { headers: { connection: "Upgrade", upgrade: "websocket", "sec-websocket-key": "abc", "sec-websocket-version": "13", origin } });
        r.on("upgrade", (res, s, cabeza) => (s.unshift(cabeza), ok({ estado: res.statusCode!, s: s as net.Socket })));
        r.on("response", (res) => (res.resume(), ok({ estado: res.statusCode! })));
        r.on("error", () => ok({ estado: 0 }));
        r.end();
      });
    try {
      expect(await (await fetch(base)).text()).toContain("core/rfb.js");
      expect((await fetch(`${base}/core/rfb.js`)).status).toBe(200);
      expect((await fetch(`${base}/secreto.js`)).status).toBe(404);
      expect((await fetch(`${base}/core/%2e%2e/secreto.js`)).status).toBe(404);
      expect((await subir("https://malo.example")).estado).toBe(403);
      const { estado, s } = await subir(base);
      expect(estado).toBe(101);
      let recibido = Buffer.alloc(0);
      s!.on("data", (d: Buffer) => (recibido = Buffer.concat([recibido, d])));
      s!.on("error", () => {});
      s!.write(delNavegador(Buffer.from("eco")));
      await expect.poll(() => recibido.toString("latin1")).toContain("eco");
      expect(recibido.toString("latin1")).toContain("RFB");
      s!.destroy();
    } finally {
      p.cerrar();
      vnc.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
