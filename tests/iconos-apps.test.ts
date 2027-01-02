/** El ícono oficial de cada app de Media: sólo PNG con la huella esperada, y copia en disco. */
import { createHash } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ICONOS_FIJOS, fuenteIcono, iconoApp, iconoValido } from "@/lib/iconos-apps";

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("resto del ícono")]);
const huella = (b: Buffer) => createHash("sha256").update(b).digest("hex");

describe("iconoValido", () => {
  it("pide PNG y la huella exacta", () => {
    expect(iconoValido(PNG, huella(PNG))).toBe(true);
    expect(iconoValido(PNG, "0".repeat(64))).toBe(false);
    const html = Buffer.from("<html>no es un ícono</html>");
    expect(iconoValido(html, huella(html))).toBe(false);
  });
});

describe("fuenteIcono", () => {
  it("ArtCraft y Avnac van fijos, en una versión exacta de su repo", async () => {
    expect(await fuenteIcono("artcraft")).toBe(ICONOS_FIJOS.artcraft);
    expect(await fuenteIcono("avnac")).toBe(ICONOS_FIJOS.avnac);
    for (const f of Object.values(ICONOS_FIJOS)) {
      expect(f.url).toMatch(/^https:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/[0-9a-f]{40}\//);
      expect(f.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it("no acepta un id con rutas", async () => {
    expect(await fuenteIcono("../geeper")).toBeNull();
    expect(await fuenteIcono("toString")).toBeNull();
  });
});

describe("iconoApp", () => {
  let dir = "";
  const antes = process.env.GEEPER_DATA;
  const fijo = { ...ICONOS_FIJOS.artcraft! };
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "geeper-iconos-"));
    process.env.GEEPER_DATA = dir;
  });
  afterAll(async () => {
    if (antes === undefined) delete process.env.GEEPER_DATA;
    else process.env.GEEPER_DATA = antes;
    Object.assign(ICONOS_FIJOS.artcraft!, fijo);
    vi.unstubAllGlobals();
    await rm(dir, { recursive: true, force: true });
  });

  it("baja una vez, comprueba la huella y luego sirve la copia sin red", async () => {
    Object.assign(ICONOS_FIJOS.artcraft!, { sha256: huella(PNG) });
    const pedir = vi.fn(async () => new Response(new Uint8Array(PNG)));
    vi.stubGlobal("fetch", pedir);
    expect(await iconoApp("artcraft")).toEqual(PNG);
    expect(await readdir(path.join(dir, "iconos-apps"))).toEqual([`${huella(PNG)}.png`]);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("sin red"); }));
    expect(await iconoApp("artcraft")).toEqual(PNG);
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  it("si lo que llega no es el ícono esperado, no lo guarda", async () => {
    Object.assign(ICONOS_FIJOS.avnac!, { sha256: "1".repeat(64) });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array(PNG))));
    expect(await iconoApp("avnac")).toBeNull();
    expect(await readdir(path.join(dir, "iconos-apps"))).not.toContain(`${"1".repeat(64)}.png`);
  });
});
