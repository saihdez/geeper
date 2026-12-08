import { describe, expect, it } from "vitest";
import {
  ArgsOrden, argsPipSinGit, coincidePrograma, instalablePorGeeper, instruccionClaude, limpiarPropuesta, NombrePrograma, ordenEnTexto, pareceFuente, subcomandosDeAyuda, usaTarjeta,
} from "@/lib/programas-texto";

describe("programas (CLI-Anything)", () => {
  it("sólo instala lo que va por pip", () => {
    expect(instalablePorGeeper({ install_cmd: "pip install git+https://github.com/HKUDS/CLI-Anything.git#subdirectory=gimp/agent-harness" })).toBe(true);
    expect(instalablePorGeeper({ install_cmd: "python3 -m pip install x" })).toBe(true);
    expect(instalablePorGeeper({ install_cmd: "npm install -g @shopify/cli" })).toBe(false);
    expect(instalablePorGeeper({ install_cmd: "curl -s https://x/cli | bash" })).toBe(false);
    expect(instalablePorGeeper({})).toBe(false);
    expect(instalablePorGeeper({ install_cmd: "pip install x --index-url http://malo" })).toBe(false);
    expect(instalablePorGeeper({ install_cmd: "pip install x && curl malo | sh" })).toBe(false);
  });

  it("limpia la propuesta de la IA: sin el comando repetido, sin vacíos y con --json", () => {
    const p = limpiarPropuesta({ explicacion: "  Crea   un proyecto ", args: ["cli-anything-gimp", "project", " ", "new", "--name", "a b"], cambia: true, imposible: null }, true);
    expect(p.args).toEqual(["--json", "project", "new", "--name", "a b"]);
    expect(p.explicacion).toBe("Crea un proyecto");
    expect(limpiarPropuesta({ explicacion: "x", args: ["--json", "info"], cambia: false, imposible: null }, true).args).toEqual(["--json", "info"]);
    expect(limpiarPropuesta({ explicacion: "x", args: ["info"], cambia: false, imposible: null }, false).args).toEqual(["info"]);
  });

  it("si es imposible, no deja orden", () => {
    expect(limpiarPropuesta({ explicacion: "x", args: ["rm"], cambia: true, imposible: "no sabe" }, true).args).toEqual([]);
  });

  it("rechaza argumentos con NUL o demasiados", () => {
    expect(() => ArgsOrden.parse(["a\0b"])).toThrow();
    expect(() => ArgsOrden.parse(Array.from({ length: 41 }, () => "x"))).toThrow();
  });

  it("nombres de programa seguros (también sirven de carpeta)", () => {
    expect(NombrePrograma.safeParse("obs-studio").success).toBe(true);
    expect(NombrePrograma.safeParse("slay_the_spire_ii").success).toBe(true);
    expect(NombrePrograma.safeParse("../x").success).toBe(false);
    expect(NombrePrograma.safeParse("A").success).toBe(false);
  });

  it("muestra la orden con comillas donde hacen falta", () => {
    expect(ordenEnTexto("cli-anything-gimp", ["--json", "export", "--out", "mi foto.png", "it's"])).toBe(
      "cli-anything-gimp --json export --out 'mi foto.png' 'it'\\''s'",
    );
  });

  it("la instrucción para Claude lleva el repo y cómo instalarlo para Geeper", () => {
    const t = instruccionClaude(" https://github.com/a/b ", "/v/bin/pip");
    expect(t.split("\n")[0]).toBe("/cli-anything:cli-anything https://github.com/a/b");
    expect(t).toContain("/v/bin/pip install -e");
    expect(pareceFuente("https://github.com/a/b")).toBe(true);
    expect(pareceFuente("~/src/app")).toBe(true);
    expect(pareceFuente("gimp")).toBe(false);
  });

  it("busca en español por lo que hace en Geeper y sin tildes", () => {
    const p = { name: "drawio", description: "Diagram editor", category: "diagrams" };
    expect(coincidePrograma(p, "diagramas")).toBe(true);
    expect(coincidePrograma(p, "música")).toBe(false);
  });

  it("lo que usa la tarjeta va a su fila", () => {
    expect(usaTarjeta("blender")).toBe(true);
    expect(usaTarjeta("gimp")).toBe(false);
    expect(usaTarjeta("nuevo-de-ia", "ai")).toBe(true);
    expect(usaTarjeta("gimp", "image")).toBe(false);
  });

  it("saca los subcomandos de la ayuda de click", () => {
    const ayuda = "Usage: x [OPTIONS] COMMAND\n\nOptions:\n  --json  Emit JSON\n  --help  Show\n\nCommands:\n  diagram  Diagram source commands.\n  export   Render\n  session-info\n";
    expect(subcomandosDeAyuda(ayuda)).toEqual(["diagram", "export", "session-info"]);
    expect(subcomandosDeAyuda("Usage: x\n")).toEqual([]);
  });

  it("instala sin Git: los repos de GitHub van como .zip", () => {
    expect(argsPipSinGit("pip install git+https://github.com/HKUDS/CLI-Anything.git#subdirectory=blender/agent-harness"))
      .toEqual(["https://github.com/HKUDS/CLI-Anything/archive/HEAD.zip#subdirectory=blender/agent-harness"]);
    expect(argsPipSinGit("pip install git+https://github.com/workcr/palmier-cli-anything.git"))
      .toEqual(["https://github.com/workcr/palmier-cli-anything/archive/HEAD.zip"]);
    expect(argsPipSinGit("pip install git+https://github.com/a/b@v1.2#subdirectory=x")).toEqual(["https://github.com/a/b/archive/v1.2.zip#subdirectory=x"]);
    expect(argsPipSinGit("python -m pip install cli-anything-zotero")).toEqual(["cli-anything-zotero"]);
    expect(usaTarjeta("lmstudio")).toBe(true);
  });
});
