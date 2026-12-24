import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cambiarPacks, dePack, estadoPacks } from "@/servicios/shady/packs-disco";
import { menuPacks } from "@/servicios/shady/packs";
import { skillDelMensaje } from "@/servicios/shady/texto";
import { POST } from "@/app/api/shady/[...ruta]/route";
describe("packs de ShadyAI", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), "shady-packs-"));
    vi.stubEnv("GEEPER_CONFIG", dir);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  it("ofrece las guías originales con sus propios comandos en un equipo nuevo", () => {
    const datos = estadoPacks(dir);
    expect(datos.skills).toHaveLength(176);
    expect(datos.conectores).toHaveLength(7);
    expect(menuPacks(datos)).toEqual([]);
    const ids = datos.skills.filter((s) => s.origen).map((s) => s.nombre);
    expect(ids).toHaveLength(118);
    cambiarPacks({ accion: "instalar", ids }, dir);
    for (const nombre of ids) {
      expect(skillDelMensaje(`/${nombre} ayuda`)?.nombre).toBe(nombre);
      expect(dePack(nombre, dir)?.instrucciones).toBeTruthy();
    }
    expect(menuPacks(estadoPacks(dir))).toHaveLength(ids.length);
    cambiarPacks({ accion: "quitar", ids }, dir);
    expect(dePack("tdd", dir)).toBeNull();
  });

  it("combina los orígenes y destaca sin reemplazar ni desinstalar la copia local", () => {
    for (const raiz of [".claude", ".agents"]) {
      for (const nombre of ["tdd", "adicional"]) {
        const ruta = path.join(dir, raiz, "skills", nombre);
        mkdirSync(ruta, { recursive: true });
        writeFileSync(path.join(ruta, "SKILL.md"), `---\nname: ${nombre}\ndescription: local\n---\nprivado`);
      }
    }
    const ids = ["tdd"];
    const datos = cambiarPacks({ accion: "instalar", ids }, dir);
    expect(menuPacks(datos).map((s) => s.nombre)).toEqual(["tdd", "adicional"]);
    expect(menuPacks(datos)[0]).toMatchObject({ de: ["Claude Code", "Codex"], descripcion: "local" });
    expect(JSON.stringify(datos)).not.toContain("privado");
    expect(dePack("tdd", dir)).toBeNull();
    const sinDestacar = cambiarPacks({ accion: "quitar", ids }, dir);
    expect(menuPacks(sinDestacar)).toHaveLength(2);
  });

  it("muestra solo nombres y orígenes de MCP", () => {
    writeFileSync(path.join(dir, ".claude.json"), JSON.stringify({ mcpServers: { blender: { command: "privado" } } }));
    mkdirSync(path.join(dir, ".codex"));
    writeFileSync(path.join(dir, ".codex/config.toml"), '[mcp_servers.blender]\nurl = "privado"');
    const { conectores } = estadoPacks(dir);
    expect(conectores).toContainEqual({ nombre: "blender", de: ["Claude Code", "Codex"] });
    expect(JSON.stringify(conectores)).not.toContain("privado");
  });

  it("rechaza selecciones parciales y skills externas ausentes", () => {
    for (const ids of [[], ["tdd", "archify"], ["tdd", "../otra"], ["otra"], ["__proto__"]]) {
      expect(() => cambiarPacks({ accion: "instalar", ids }, dir)).toThrow();
    }
    expect(menuPacks(estadoPacks(dir))).toEqual([]);
    cambiarPacks({ accion: "instalar", ids: ["tdd"] }, dir);
    writeFileSync(path.join(dir, "shady", "packs-pc.json"), "roto");
    expect(() => cambiarPacks({ accion: "quitar", ids: ["tdd"] }, dir)).toThrow(/leer tus packs/);
  });

  it("bloquea cambios desde otro equipo antes de llegar al servicio", async () => {
    const req = new Request("http://otro/api/shady/packs", { method: "POST", headers: { host: "otro" } });
    const r = await POST(req, { params: Promise.resolve({ ruta: ["packs"] }) });
    expect(r.status).toBe(400);
    expect(await r.text()).toContain("PC");
  });
});
