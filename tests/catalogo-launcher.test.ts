import { generateKeyPairSync, sign } from "node:crypto";
import { describe, expect, it } from "vitest";
import { firmaValida, leerCatalogo } from "@/lib/catalogo-launcher";

/** Un trozo del catálogo real del ArtCraft Launcher, con lo que lee Geeper y lo que ignora. */
const CATALOGO = `
generated_at = "2026-12-14T16:20:05.208Z"

[launcher]
id = "artcraft-launcher"
repo = "storytold/craft-launcher"
[launcher.releases.stable]
version = "0.20.9"

[[apps]]
color = [47, 123, 245]
id = "photocraft"
name = "PhotoCraft"
publisher = "ArtCraft"
repo = "storytold/photocraft"
tagline = "Image editing"
kind = "official"
icon_url = "https://getartcraft.com/launcher-app-icons/photocraft-abc.png"
icon_sha256 = "${"D".repeat(64)}"
nightly_icon_url = "https://getartcraft.com/launcher-nightly-icons/photocraft-def.png"
nightly_icon_sha256 = "${"e".repeat(64)}"
[apps.details]
headline = "The image editor you already know how to use."
about = "Layers, masks.\\n\\nPhotoCraft keeps the menus \\"you know\\"."
[[apps.details.features]]
title = "Native GPU canvas"
[apps.releases.stable]
tag = "v0.24.6"
version = "0.24.6"
html_url = "https://github.com/storytold/photocraft/releases/tag/v0.24.6"
published_at = "2026-12-10T22:33:27Z"
[[apps.releases.stable.assets]]
name = "photocraft-0.24.6-linux-x86_64.tar.gz"
sha256 = "${"a".repeat(64)}"
[[apps.releases.stable.assets]]
name = "photocraft-web-0.24.6.zip"
sha256 = "${"B".repeat(64)}"
[apps.releases.nightly]
version = "0.25.0"

[[apps]]
id = "mailcraft"
name = "MailCraft"
publisher = "UCS Labs"
repo = "UCSLabs/mailcraft"
kind = "community"
icon_url = "https://otro-sitio.example/icono.png"
icon_sha256 = "${"f".repeat(64)}"
about = """
Un texto de varias líneas
version = "9.9.9"
"""
[apps.releases.stable]
version = "0.18.0"
published_at = "2026-12-14T01:00:00Z"
html_url = "https://github.com/UCSLabs/mailcraft/releases/tag/v0.18.0"
[[apps.releases.stable.assets]]
name = "mailcraft-web-0.18.0.tar.gz"
sha256 = "${"c".repeat(64)}"

[[apps]]
id = "notecraft"
name = "NoteCraft"
publisher = "AlienTech"
repo = "AlienTechSoftware/notecraft"
kind = "community"

[[apps]]
id = "../malo"
name = "Malo"
repo = "x/y"
`;

describe("El catálogo del ArtCraft Launcher", () => {
  it("conserva el primer archivo web válido y cierra el último al final del texto", () => {
    const app = (id: string) => `[[apps]]
id = "${id}"
name = "App"
repo = "a/b"
color = [256, 0, 0]
icon_sha256 = "${"D".repeat(64)}"
icon_url = "https://getartcraft.com/launcher-app-icons/app.png"`;
    const archivo = (version: number, hash: string) => `[[apps.releases.stable.assets]]
name = "app-web-${version}.0.0.zip"
sha256 = "${hash}"`;
    const hash = "a".repeat(64);
    const apps = leerCatalogo([
      app("uno"), archivo(1, "incompleto"), archivo(2, hash), archivo(3, hash),
      app("dos"), archivo(4, hash),
    ].join("\r\n"));
    expect(apps.map((a) => a.web?.archivo)).toEqual(["app-web-2.0.0.zip", "app-web-4.0.0.zip"]);
    expect(apps[0]).toMatchObject({ color: null, icono: { sha256: "d".repeat(64) } });
  });

  it("lee cada app con su última versión estable y su archivo web", () => {
    const apps = leerCatalogo(CATALOGO);
    expect(apps.map((a) => a.id)).toEqual(["photocraft", "mailcraft", "notecraft"]);
    // La ficha (titular, funciones, capturas) la prueba ficha-apps.test.ts.
    expect(apps[0]).toMatchObject({
      id: "photocraft", nombre: "PhotoCraft", editor: "ArtCraft", repo: "storytold/photocraft", lema: "Image editing", comunidad: false,
      color: [47, 123, 245], version: "0.24.6", fecha: "2026-12-10T22:33:27Z", url: "https://github.com/storytold/photocraft/releases/tag/v0.24.6",
      web: { archivo: "photocraft-web-0.24.6.zip", sha256: "b".repeat(64) },
      icono: { url: "https://getartcraft.com/launcher-app-icons/photocraft-abc.png", sha256: "d".repeat(64) },
    });
    // Un ícono fuera de getartcraft.com no se acepta (y sin dirección, la huella sola tampoco).
    expect(apps[1]!.icono).toBeNull();
    // La versión de «nightly» y lo que va dentro de un texto de varias líneas no se confunden con la estable.
    expect(apps[1]).toMatchObject({ editor: "UCS Labs", comunidad: true, version: "0.18.0", web: { archivo: "mailcraft-web-0.18.0.tar.gz" } });
    expect(apps[2]).toMatchObject({ version: null, web: null });
  });

  it("sólo acepta la firma de la clave fija sobre esos mismos bytes", () => {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const pem = publicKey.export({ type: "spki", format: "pem" }).toString();
    const bytes = Buffer.from(CATALOGO);
    const firma = sign(null, bytes, privateKey).toString("base64");
    expect(firmaValida(bytes, firma, pem)).toBe(true);
    expect(firmaValida(Buffer.concat([bytes, Buffer.from(" ")]), firma, pem)).toBe(false);
    expect(firmaValida(bytes, "no-es-una-firma", pem)).toBe(false);
    // Con la clave del Launcher, una firma hecha con otra clave no vale.
    expect(firmaValida(bytes, firma)).toBe(false);
  });
});
