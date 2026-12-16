import { spawn } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const enLinux = process.platform === "linux";

describe("ventana integrada: el entorno de Broadway", () => {
  it("dibuja en Broadway y no abre otra ventana en el escritorio", async () => {
    const { entornoBroadway } = await import("@/lib/ventana-integrada");
    const env = entornoBroadway({ DISPLAY: ":0", WAYLAND_DISPLAY: "wayland-0", HOME: "/home/x" } as unknown as NodeJS.ProcessEnv, 42);
    expect(env).toMatchObject({ GDK_BACKEND: "broadway", BROADWAY_DISPLAY: ":42", HOME: "/home/x", WEBKIT_DISABLE_DMABUF_RENDERER: "1" });
    expect(env.DISPLAY).toBeUndefined();
    expect(env.WAYLAND_DISPLAY).toBeUndefined();
  });
});

describe.runIf(enLinux)("ventana integrada: abrir y cerrar con un broadwayd de mentira", () => {
  let dir = "";
  let pathAntes: string | undefined;

  beforeAll(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), "geeper-broadway-"));
    // Escucha en el puerto que le pasan, como broadwayd: `:n --address 127.0.0.1 --port P`.
    const falso = path.join(dir, "broadwayd");
    writeFileSync(falso, `#!/usr/bin/env node
const a = process.argv.slice(2);
const puerto = Number(a[a.indexOf("--port") + 1]);
require("node:net").createServer(() => {}).listen(puerto, a[a.indexOf("--address") + 1]);
`);
    chmodSync(falso, 0o755);
    pathAntes = process.env.PATH;
    process.env.PATH = `${dir}${path.delimiter}${process.env.PATH ?? ""}`;
    vi.resetModules();
  });

  afterAll(() => {
    process.env.PATH = pathAntes;
    rmSync(dir, { recursive: true, force: true });
    vi.resetModules();
  });

  const escucha = (puerto: number) =>
    new Promise<boolean>((ok) => {
      const c = net.connect({ host: "127.0.0.1", port: puerto });
      c.once("connect", () => (c.destroy(), ok(true)));
      c.once("error", () => ok(false));
    });
  const esperar = async (cond: () => Promise<boolean>) => {
    for (let i = 0; i < 40 && !(await cond()); i++) await new Promise((r) => setTimeout(r, 50));
    return cond();
  };

  it("lanza el programa cuando la página se conecta, reusa la vista y al cerrar no queda nada escuchando", async () => {
    const m = await import("@/lib/ventana-integrada");
    expect(m.motivoSinIntegrar()).toBeNull();
    let envDado: NodeJS.ProcessEnv | null = null;
    const l = await m.lanzarIntegrado("prueba", (env) => {
      envDado = env;
      return spawn("sleep", ["30"], { stdio: "ignore" });
    }, { DISPLAY: ":0" } as unknown as NodeJS.ProcessEnv);
    expect(l).not.toBeNull();
    const puerto = l!.puerto;
    expect(m.integradaAbierta("prueba")).toBe(puerto);
    // Sin la página todavía no se lanza.
    await new Promise((r) => setTimeout(r, 400));
    expect(envDado).toBeNull();
    const pagina = net.connect({ host: "127.0.0.1", port: puerto });
    const proceso = await l!.proceso;
    expect(proceso).not.toBeNull();
    expect(envDado!.GDK_BACKEND).toBe("broadway");
    expect(envDado!.DISPLAY).toBeUndefined();
    // Abrir otra vez el mismo programa da la misma vista (no otra copia).
    await expect(m.abrirPrograma({ id: "prueba", ruta: "sleep", args: ["30"], cwd: dir }, "dentro")).resolves.toEqual({ donde: "dentro", puerto });
    pagina.destroy();
    m.cerrarIntegrada("prueba");
    expect(m.integradaAbierta("prueba")).toBeNull();
    expect(await esperar(async () => !(await escucha(puerto)))).toBe(true);
  });

  it("si el programa se cierra solo, su Broadway también se apaga", async () => {
    const m = await import("@/lib/ventana-integrada");
    const l = await m.lanzarIntegrado("se-cierra", () => spawn("true", [], { stdio: "ignore" }));
    const pagina = net.connect({ host: "127.0.0.1", port: l!.puerto });
    await l!.proceso;
    pagina.destroy();
    expect(await esperar(async () => m.integradaAbierta("se-cierra") === null)).toBe(true);
    expect(await esperar(async () => !(await escucha(l!.puerto)))).toBe(true);
  });

  it("cerrar antes de que se conecte la página no lanza el programa", async () => {
    const m = await import("@/lib/ventana-integrada");
    let lanzado = false;
    const l = await m.lanzarIntegrado("sin-pagina", () => ((lanzado = true), spawn("true")));
    m.cerrarIntegrada("sin-pagina");
    await expect(l!.proceso).resolves.toBeNull();
    expect(lanzado).toBe(false);
  });
});

describe("ventana integrada: ver si la página se conectó", () => {
  const tabla = [
    "  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode",
    "   0: 0100007F:46A6 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 1",
    "   1: 0100007F:46A6 0100007F:C350 01 00000000:00000000 00:00000000 00000000  1000        0 2",
  ].join("\n");
  it("cuenta sólo una conexión establecida al puerto de la vista", async () => {
    const { hayConexion } = await import("@/lib/ventana-integrada");
    expect(hayConexion(tabla, 0x46a6)).toBe(true);
    expect(hayConexion(tabla, 0xc350)).toBe(false); // ése es el puerto del otro lado
    expect(hayConexion(tabla.split("\n").slice(0, 2).join("\n"), 0x46a6)).toBe(false); // sólo escuchando
  });
});

describe("pantallas de Broadway ocupadas por otro Geeper", () => {
  it("el archivo de la pantalla :47 es broadway48.socket", async () => {
    const { socketBroadway } = await import("@/lib/ventana-integrada");
    expect(socketBroadway(47, "/run/user/1000")).toBe("/run/user/1000/broadway48.socket");
  });
});
