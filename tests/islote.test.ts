import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/islote/route";
import { estadoIslote, lugarIslote, pedirIslote } from "@/lib/islote";

// Antes de importar: la marca de la versión puesta va en la carpeta de herramientas.
const carpeta = vi.hoisted(() => {
  const dir = process.getBuiltinModule("node:fs").mkdtempSync(process.getBuiltinModule("node:path").join(process.getBuiltinModule("node:os").tmpdir(), "geeper-islote-"));
  process.env.GEEPER_HERRAMIENTAS = dir;
  return dir;
});
const pedido = (host: string, accion: string) => new Request(`http://${host}/api/islote`, { method: "POST", headers: { host, "content-type": "application/json" }, body: JSON.stringify({ accion }) });
afterEach(() => vi.unstubAllEnvs());

/** Un Islote de mentira y un `pgrep` que mira si ese quedó «abierto». */
function falso() {
  const programa = path.join(carpeta, "Islote");
  const marca = path.join(carpeta, "abierto");
  fs.rmSync(marca, { force: true });
  fs.writeFileSync(programa, `#!/bin/sh\n[ "$1" = --mostrar ] && touch ${marca} || rm -f ${marca}\n`, { mode: 0o755 });
  fs.writeFileSync(path.join(carpeta, "pgrep"), `#!/bin/sh\n[ -e ${marca} ] && echo 123\n`, { mode: 0o755 });
  vi.stubEnv("GEEPER_ISLOTE", programa);
  vi.stubEnv("PATH", `${carpeta}:${process.env.PATH}`);
  return marca;
}

describe("Islote", () => {
  it("sabe dónde queda en cada sistema", () => {
    expect(lugarIslote("wsl", "/mnt/c/Users/a/AppData/Local", "/home/a")).toBe("/mnt/c/Users/a/AppData/Local/Islote/Islote.exe");
    expect(lugarIslote("windows", "C:\\Users\\a\\AppData\\Local", "")).toBe("C:\\Users\\a\\AppData\\Local\\Islote\\Islote.exe");
    expect(lugarIslote("linux", "", "/home/a")).toBe("/home/a/.local/share/Islote/Islote");
    // Sin administrador: la carpeta de apps de la persona, no la de toda la Mac.
    expect(lugarIslote("mac", "", "/Users/a")).toBe("/Users/a/Applications/Islote.app/Contents/MacOS/Islote");
  });

  describe.runIf(process.platform === "linux")("en la PC", () => {
    it("sin instalar no se ofrece ni se abre", async () => {
      vi.stubEnv("GEEPER_ISLOTE", path.join(carpeta, "no-existe"));
      expect(await estadoIslote()).toEqual({ instalado: false, abierto: false });
      await expect(pedirIslote("mostrar")).rejects.toThrow("no está instalado");
    });

    it("se abre, se ve abierto y se apaga", async () => {
      falso();
      expect(await estadoIslote()).toEqual({ instalado: true, abierto: false });
      expect(await (await POST(pedido("localhost:3300", "mostrar"))).json()).toEqual({ instalado: true, abierto: true });
      expect(await (await GET(new Request("http://localhost:3300/api/islote", { headers: { host: "localhost:3300" } }))).json()).toEqual({ instalado: true, abierto: true });
      expect(await pedirIslote("apagar")).toEqual({ instalado: true, abierto: false });
    });

    it("si Geeper la trae, encenderla la pone, y una más nueva reemplaza a la abierta", async () => {
      falso();
      const guion = fs.readFileSync(path.join(carpeta, "Islote"), "utf8");
      const incluida = path.join(carpeta, "incluida");
      const lugar = path.join(carpeta, "puesta", "Islote");
      fs.mkdirSync(incluida);
      const traer = (v: string) => {
        fs.writeFileSync(path.join(incluida, "Islote"), `${guion}# ${v}\n`, { mode: 0o755 });
        fs.writeFileSync(path.join(incluida, "version.txt"), v);
      };
      traer("uno");
      vi.stubEnv("GEEPER_ISLOTE", lugar);
      vi.stubEnv("GEEPER_ISLOTE_INCLUIDA", incluida);
      expect(await estadoIslote()).toEqual({ instalado: true, abierto: false });
      expect(await pedirIslote("mostrar")).toEqual({ instalado: true, abierto: true });
      expect(fs.readFileSync(lugar, "utf8")).toContain("# uno");
      traer("dos");
      expect(await pedirIslote("mostrar")).toEqual({ instalado: true, abierto: true });
      expect(fs.readFileSync(lugar, "utf8")).toContain("# dos");
    });

    it("avisa si no llegó a abrirse", async () => {
      falso();
      fs.writeFileSync(path.join(carpeta, "Islote"), "#!/bin/sh\n", { mode: 0o755 });
      await expect(pedirIslote("mostrar", 500)).rejects.toThrow("no se abrió");
    });

    it("desde otro equipo no se toca", async () => {
      const marca = falso();
      expect((await POST(pedido("192.168.1.5:3300", "mostrar"))).ok).toBe(false);
      expect(fs.existsSync(marca)).toBe(false);
    });
  });
});
