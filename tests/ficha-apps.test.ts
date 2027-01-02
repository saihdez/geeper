import { describe, expect, it } from "vitest";
import { leerCatalogo } from "@/lib/catalogo-launcher";
import { enEspanol, leerReleases, tipoImagen } from "@/lib/ficha-apps";

const CATALOGO = `
[[apps]]
id = "filmcraft"
name = "FilmCraft"
repo = "storytold/filmcraft"
website = "https://getartcraft.com/apps/filmcraft"
[apps.details]
headline = "Professional video editing, rebuilt from the ground up."
about = "A native video editor."
platforms = "macOS, Windows, Linux, FreeBSD, web"
[[apps.details.features]]
title = "Real layered files"
text = "Opens and saves layered PSD and PSB documents."
[[apps.details.features]]
title = "Sin texto"
[[apps.details.shots]]
caption = "The Edit view"
key = "hero"
url = "https://getartcraft.com/launcher-screenshots/v1/filmcraft/hero.jpg"
[[apps.details.shots]]
caption = "De otro sitio"
key = "malo"
url = "https://example.com/x.jpg"
`;

describe("ficha de las apps", () => {
  it("lee la ficha, el sitio y sólo las capturas de getartcraft.com", () => {
    const [a] = leerCatalogo(CATALOGO);
    expect(a!.sitio).toBe("https://getartcraft.com/apps/filmcraft");
    expect(a!.ficha.titular).toMatch(/^Professional video editing/);
    expect(a!.ficha.funciones).toEqual([{ titulo: "Real layered files", texto: "Opens and saves layered PSD and PSB documents." }]);
    expect(a!.ficha.capturas.map((c) => c.clave)).toEqual(["hero"]);
  });

  it("traduce lo que conoce y deja igual lo que no", () => {
    expect(enEspanol("Real layered files")).not.toBe("Real layered files");
    expect(enEspanol("Algo nuevo del catálogo")).toBe("Algo nuevo del catálogo");
  });

  it("de las releases quita borradores y versiones de prueba", () => {
    const n = leerReleases([
      { tag_name: "v1.2.0", html_url: "https://github.com/a/b/releases/tag/v1.2.0", body: "## Fixed", published_at: "2026-12-01T00:00:00Z" },
      { tag_name: "v1.3.0-nightly", html_url: "https://github.com/a/b/releases/tag/x", prerelease: true },
      { tag_name: "v1.1.0", html_url: "https://github.com/a/b/x", draft: true },
      { tag_name: "v1.0.0", html_url: "http://malo" },
    ]);
    expect(n.map((x) => x.version)).toEqual(["1.2.0"]);
  });

  it("sólo acepta capturas que son imágenes", () => {
    expect(tipoImagen(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(tipoImagen(Buffer.from("<html>no</html>"))).toBeNull();
  });
});
