import { describe, expect, it } from "vitest";
import { ARTCRAFT, versionDeCarpeta } from "@/servicios/artcraft";

describe("Media: ArtCraft", () => {
  it("lee la versión de la carpeta instalada", () => {
    expect(versionDeCarpeta(`/x/artcraft/0.41.1/artcraft-${ARTCRAFT.version}-linux-x86_64`)).toBe(ARTCRAFT.version);
    expect(versionDeCarpeta("/x/artcraft/otra-cosa")).toBeNull();
  });

  it("fija el archivo y la suma de esa versión", () => {
    expect(ARTCRAFT.archivo).toContain(ARTCRAFT.version);
    expect(ARTCRAFT.sha256).toMatch(/^[a-f0-9]{64}$/);
  });
});
