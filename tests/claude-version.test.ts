/** Los nombres cortos de Claude apuntan a la versión más nueva que vio ShadyAI, aunque Claude Code esté viejo. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { nombreConVersion, ultimosClaude, versionesClaude } from "@/servicios/claude-version";
import { actualizarFuente, estadoVacio } from "@/servicios/shady/catalogo-modelos";

const ruta = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "claude-version-")), "catalogo.json");
const guardar = (ids: string[]) => {
  fs.writeFileSync(ruta, JSON.stringify(actualizarFuente(estadoVacio("2026-12-01"), "claude", ids.map((id) => ({ id, nombre: id })), "2026-12-01")));
  fs.utimesSync(ruta, new Date(), new Date(Date.now() + ids.length * 1000));
};
afterEach(() => { delete process.env.GEEPER_CATALOGO_MODELOS; });

describe("la versión de cada nombre corto de Claude", () => {
  it("usa la más nueva y se entera cuando sale otra, sin reiniciar", () => {
    process.env.GEEPER_CATALOGO_MODELOS = ruta;
    guardar(["claude-opus-5-5"]);
    expect(nombreConVersion("opus", "Claude Opus")).toBe("Claude Opus 5.5");
    guardar(["claude-opus-5-5", "claude-opus-5-6", "claude-sonnet-5-6"]);
    expect(ultimosClaude()).toEqual({ opus: "claude-opus-5-6", sonnet: "claude-sonnet-5-6" });
    expect(versionesClaude({})).toEqual({ ANTHROPIC_DEFAULT_OPUS_MODEL: "claude-opus-5-6", ANTHROPIC_DEFAULT_SONNET_MODEL: "claude-sonnet-5-6" });
  });

  it("lo que la persona fijó manda", () => {
    process.env.GEEPER_CATALOGO_MODELOS = ruta;
    guardar(["claude-opus-5-6"]);
    expect(versionesClaude({ ANTHROPIC_DEFAULT_OPUS_MODEL: "claude-opus-5-5" })).toEqual({});
  });

  it("sin catálogo todo sigue como siempre", () => {
    process.env.GEEPER_CATALOGO_MODELOS = "/no/existe.json";
    expect(versionesClaude({})).toEqual({});
    expect(nombreConVersion("opus", "Claude Opus")).toBe("Claude Opus");
  });
});
