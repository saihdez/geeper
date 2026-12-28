import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/islote/route";
import { estadoIslote, lugarIslote, pedirIslote } from "@/lib/islote";

const carpeta = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-islote-"));
const pedido = (host: string, accion: string) => new Request(`http://${host}/api/islote`, { method: "POST", headers: { host, "content-type": "application/json" }, body: JSON.stringify({ accion }) });
afterEach(() => vi.unstubAllEnvs());

/** Un Islote de mentira y un `pgrep` que mira si ese quedó «abierto». */
function falso() {
  const programa = path.join(carpeta, "Islote");
  const marca = path.join(carpeta, "abierto");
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
