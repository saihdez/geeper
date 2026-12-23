/** «Desde una carpeta»: la caja de Claude, el trabajo con un Claude de mentira y lo que se puede servir. */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { servible } from "@/lib/archivos-servibles";
import { ajustesCaja, argsClaudeBrag, entornoLimpio, faltaCaja, type Programas } from "@/lib/brag-caja";
import { crearBrag, descendientes } from "@/servicios/brag-trabajo";
import { dirBrag } from "@/lib/brag";

const p: Programas = { node: "/n/bin/node", ffmpeg: "/f/ffmpeg", ffprobe: "/f/ffprobe", hyperframes: "/m/.bin/hyperframes", navegadores: "/nav", modulos: "/m", extras: ["/libs"] };

describe("la caja de Claude", () => {
  const ajustes = ajustesCaja("/casa/datos/_brag/abc/trabajo", p, "/casa");

  it("sin internet, sin la carpeta personal ni los discos, y no corre sin protección", () => {
    const s = ajustes.sandbox;
    expect(s).toMatchObject({ enabled: true, failIfUnavailable: true, allowUnsandboxedCommands: false, network: { allowedDomains: [], strictAllowlist: true } });
    expect(s.filesystem.denyRead).toEqual(expect.arrayContaining(["/casa", "/mnt"]));
    expect(s.filesystem.allowWrite).toEqual(["/casa/datos/_brag/abc/trabajo"]);
  });

  it("abre Claude sin la configuración de la persona y sin permisos sueltos", () => {
    const a = argsClaudeBrag({ ajustes, sistema: "x" });
    for (const f of ["--safe-mode", "--restricted", "--strict-mcp-config", "--no-session-persistence"]) expect(a).toContain(f);
    expect(a[a.indexOf("--permission-prompts") + 1]).toBe("none");
    expect(a).not.toContain("--dangerously-skip-permissions");
    // El único permiso extra son los comandos, y la caja de arriba los encierra a todos.
    expect(a[a.indexOf("--allowedTools") + 1]).toBe("Bash");
    expect(a.filter((x) => x === "--allowedTools")).toHaveLength(1);
    expect(a.join(" ")).not.toContain("WebFetch");
  });

  it("no le pasa claves del entorno", () => {
    const env = entornoLimpio("/t", p, { HOME: "/casa", ANTHROPIC_API_KEY: "x", NVIDIA_API_KEY: "y", FREELLMAPI_API_KEY: "z" } as unknown as NodeJS.ProcessEnv);
    expect(env.HOME).toBe("/casa");
    expect(Object.keys(env).join(" ")).not.toMatch(/KEY|TOKEN/);
  });

  it("sin bwrap o socat no se hace", () => {
    expect(faltaCaja(() => false, "linux")).toMatch(/protege/);
    expect(faltaCaja(() => true, "win32")).toMatch(/Linux/);
    expect(faltaCaja(() => true, "linux")).toBeNull();
  });
});

// El trabajo entero usa `timeout` y /proc: sólo en Linux.
describe.skipIf(process.platform !== "linux" || !!faltaCaja())("el trabajo, con un Claude de mentira", () => {
  let base: string;
  let origen: string;
  const h = (signal = new AbortController().signal) => ({ log: () => {}, etapa: async () => {}, signal });
  const pedido = () => ({ carpeta: origen, pedido: "alegre", forma: "vertical" as const, segundos: 20 as const });
  const falso = (cuerpo: string) => {
    const r = path.join(base, "claude-falso");
    fs.writeFileSync(r, `#!/bin/sh\n${cuerpo}\n`, { mode: 0o755 });
    process.env.GEEPER_CLAUDE = r;
  };

  beforeAll(() => {
    // En la carpeta personal: lo de /tmp no se puede elegir.
    base = fs.realpathSync(fs.mkdtempSync(path.join(os.homedir(), "geeper-prueba-brag-")));
    origen = path.join(base, "fotos");
    fs.mkdirSync(origen);
    fs.writeFileSync(path.join(origen, "foto.jpg"), "jpg");
    fs.writeFileSync(path.join(origen, ".env"), "SECRETO=1");
    fs.writeFileSync(path.join(base, "skill.md"), "# brag");
    process.env.GEEPER_BRAG_SKILL = path.join(base, "skill.md");
    process.env.GEEPER_DATA = path.join(base, "datos");
  });
  afterAll(() => {
    for (const k of ["GEEPER_CLAUDE", "GEEPER_BRAG_SKILL", "GEEPER_DATA"]) delete process.env[k];
    fs.rmSync(base, { recursive: true, force: true });
  });

  it("entrega el video, borra la copia y no toca el original", async () => {
    falso(`cat >/dev/null
mkdir -p brag-output; ls -A proyecto > brag-output/share-copy.txt; echo v > brag-output/brag.mp4; ln -s ${origen}/.env brag-output/brag.jpg`);
    const r = await crearBrag("trabajo000001", pedido(), h());
    expect(r.archivos).toEqual(["brag.mp4", "share-copy.txt"]);
    const dir = dirBrag("trabajo000001");
    expect(fs.readFileSync(path.join(dir, "salida", "share-copy.txt"), "utf8").trim()).toBe("foto.jpg");
    expect(fs.existsSync(path.join(dir, "trabajo"))).toBe(false);
    expect(fs.readdirSync(origen).sort()).toEqual([".env", "foto.jpg"]);

    const datos = process.env.GEEPER_DATA!;
    expect(await servible(datos, "_brag/trabajo000001/salida/brag.mp4")).toBe(true);
    expect(await servible(datos, "_brag/trabajo000001/trabajo/proyecto/foto.jpg")).toBe(false);
  });

  it("un fallo se explica en palabras simples y no deja copia", async () => {
    falso(`cat >/dev/null; echo '{"type":"result","is_error":true,"result":"usage limit reached"}'; exit 1`);
    await expect(crearBrag("trabajo000002", pedido(), h())).rejects.toThrow(/límite de tu suscripción/);
    expect(fs.existsSync(path.join(dirBrag("trabajo000002"), "trabajo"))).toBe(false);
  });

  it("cancelar mata también lo que se salió del grupo", async () => {
    const marca = path.join(base, "pid");
    falso(`cat >/dev/null; setsid sleep 60 & echo $! > ${marca}; wait`);
    const corte = new AbortController();
    const promesa = crearBrag("trabajo000003", pedido(), h(corte.signal));
    await expect.poll(() => fs.existsSync(marca) && fs.readFileSync(marca, "utf8").trim()).toBeTruthy();
    const pid = Number(fs.readFileSync(marca, "utf8"));
    corte.abort();
    await expect(promesa).rejects.toThrow("Cancelado");
    await expect.poll(() => fs.existsSync(`/proc/${pid}`) && !/\) Z /.test(fs.readFileSync(`/proc/${pid}/stat`, "utf8"))).toBe(false);
  });

  it("ve a los descendientes", () => {
    const hijo = spawn("sleep", ["5"]);
    expect(descendientes(process.pid)).toContain(hijo.pid);
    hijo.kill();
  });
});
