import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cambiarPacks, dePack, estadoPacks, prepararPack } from "@/lib/shady/packs-disco";
import { comandoPack, elementosPack, esConector, packs } from "@/lib/shady/packs";
import { skillDelMensaje } from "@/lib/shady/texto";
import { POST } from "@/app/api/shady/[...ruta]/route";
import es from "../mensajes/es/shady.json";
import en from "../mensajes/en/shady.json";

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

  it("el catálogo entero tiene traducciones y comandos que el servicio puede usar", () => {
    expect(new Set(elementosPack).size).toBe(elementosPack.length);
    cambiarPacks({ accion: "instalar", ids: elementosPack });
    for (const id of elementosPack) {
      expect(es.packs.items[id]).toBeTruthy();
      expect(en.packs.items[id]).toBeTruthy();
      const comando = skillDelMensaje(`/${comandoPack(id)} Ayúdame`);
      const resultado = prepararPack(comando);
      expect(resultado?.pedido).toContain("Ayúdame");
      expect(resultado?.pedido).not.toContain("undefined");
      expect(!!resultado?.mcp).toBe(esConector(id));
    }
  });

  it("instala packs y elementos sueltos, conserva lo demás y quita solo lo elegido", () => {
    expect(estadoPacks().instalados).toEqual([]);
    expect(dePack("g-video")).toBeNull();
    cambiarPacks({ accion: "instalar", ids: packs.video });
    cambiarPacks({ accion: "instalar", ids: ["video", "ads", "ads"] });
    expect(estadoPacks().instalados).toEqual([...packs.video, "ads"]);
    expect(dePack("g-video")).toMatchObject({ tipo: "skill" });
    cambiarPacks({ accion: "quitar", ids: ["ads"] });
    expect(estadoPacks().instalados).toEqual(packs.video);
    expect(dePack("g-ads")).toBeNull();
  });

  it("solo el comando explícito añade la URL fijada para ese conector", () => {
    const comando = skillDelMensaje("/g-docs-openai API");
    expect(prepararPack(comando)).toBeNull();
    cambiarPacks({ accion: "instalar", ids: ["docs-openai", "docs-cloudflare"] });
    expect(prepararPack(skillDelMensaje("ayuda /g-docs-openai"))).toBeNull();
    expect(prepararPack(comando)?.mcp).toMatchObject({
      claude: { "g-docs-openai": { type: "http", url: "https://developers.openai.com/mcp" } },
      codex: ["-c", 'mcp_servers.g-docs-openai.url="https://developers.openai.com/mcp"'],
    });
    cambiarPacks({ accion: "quitar", ids: ["docs-openai"] });
    expect(prepararPack(comando)).toBeNull();
  });

  it("rechaza entradas fuera del catálogo sin instalar una selección parcial", () => {
    for (const ids of [[], ["ads", "../otra"], ["https://ejemplo.test"], ["__proto__"]]) {
      expect(() => cambiarPacks({ accion: "instalar", ids })).toThrow();
    }
    expect(() => cambiarPacks({ accion: "instalar", ids: ["ads"], url: "otra" })).toThrow();
    expect(estadoPacks().instalados).toEqual([]);
    cambiarPacks({ accion: "instalar", ids: ["ads"] });
    writeFileSync(path.join(dir, "shady", "packs.json"), "roto");
    expect(() => cambiarPacks({ accion: "quitar", ids: ["ads"] })).toThrow(/leer tus packs/);
  });

  it("bloquea cambios desde otro equipo antes de llegar al servicio", async () => {
    const req = new Request("http://otro/api/shady/packs", { method: "POST", headers: { host: "otro" } });
    const r = await POST(req, { params: Promise.resolve({ ruta: ["packs"] }) });
    expect(r.status).toBe(400);
    expect(await r.text()).toContain("PC");
  });
});
