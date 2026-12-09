import { describe, expect, it } from "vitest";
import {
  ArgsOrden, argsPipSinGit, coincidePrograma, elegirComandos, grupoPrograma, leerComandosApp, instalablePorGeeper, instruccionClaude, limpiarPropuesta, motivoFallo, NombrePrograma, promptOrden, ordenEnTexto, pareceFuente, subcomandosDeAyuda, usaTarjeta,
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

  it("las apps de Media son programas: se instalan desde Geeper y van en su grupo", () => {
    expect(instalablePorGeeper({ install_cmd: undefined, _source: "craft" })).toBe(true);
    expect(grupoPrograma({ name: "vectorcraft", _source: "craft" })).toBe("Tus apps de Media");
    expect(grupoPrograma({ name: "blender", _source: "harness" })).toBe("Los que Geeper ya usa");
    expect(grupoPrograma({ name: "zotero", _source: "harness" })).toBeNull();
    expect(usaTarjeta("craft-anything")).toBe(true);
    expect(usaTarjeta("vectorcraft", "media")).toBe(false);
    expect(limpiarPropuesta({ explicacion: "x", args: ["vectorcraft-cli", "info", "a.svg"], cambia: false, imposible: null }, false).args).toEqual(["info", "a.svg"]);
  });

  it("lee las órdenes de cada app, en cualquiera de sus tres formatos", () => {
    const vector = JSON.stringify([{ id: "file.new", label: "New…", menu: ["File"], params: "{width?}" }, { id: "object.rotate", label: "Rotate…", menu: ["Object", "Transform"] }]);
    expect(leerComandosApp(vector)).toEqual([
      { id: "file.new", texto: "New… — File — params: {width?}" },
      { id: "object.rotate", texto: "Rotate… — Object › Transform" },
    ]);
    const anything = JSON.stringify([{ command: "core-target-open", title: "Open", summary: "Open a file." }]);
    expect(leerComandosApp(anything)).toEqual([{ id: "core-target-open", texto: "Open — Open a file." }]);
    const tabla = "file.new                                     New…                             File\r\nedit.fill                                    Fill…                            Edit\nbasura\n";
    expect(leerComandosApp(tabla)).toEqual([{ id: "file.new", texto: "New… — File" }, { id: "edit.fill", texto: "Fill… — Edit" }]);
    expect(leerComandosApp("")).toEqual([]);
  });

  it("elige las órdenes que tienen que ver con el pedido, también si está en español", () => {
    const lista = [
      { id: "file.new", texto: "New" }, { id: "object.rotate", texto: "Rotate" }, { id: "file.export", texto: "Export…" },
      { id: "type.text", texto: "Type tool" }, { id: "view.zoom", texto: "Zoom" },
    ];
    expect(elegirComandos(lista, "gira el logo 90 grados").map((c) => c.id)).toEqual(["object.rotate"]);
    expect(elegirComandos(lista, "exporta a png con un texto").map((c) => c.id).sort()).toEqual(["file.export", "type.text"]);
    expect(elegirComandos(lista, "zz", 2).map((c) => c.id)).toEqual(["file.new", "object.rotate"]);
  });

  it("motivoFallo deja legible el error en JSON de las apps de Media", () => {
    const json = '{"error":{"category":"input","code":"bad_input","message":"No AI backend named \\"local\\"","remediation":"See `craft-anything-cli ai list`."}}';
    expect(motivoFallo(json)).toBe('No AI backend named "local"\nSee `craft-anything-cli ai list`.');
    expect(motivoFallo("a\nb")).toBe("a\nb");
    expect(motivoFallo("{roto")).toBe("{roto");
  });

  it("el pedido le dice a la IA que use los nombres de la configuración actual", () => {
    const p = promptOrden({ programa: "Craft Anything", comando: "craft-anything-cli", ayuda: "", pedido: "x", carpeta: "/t" });
    expect(p).toContain("Cómo está configurado ahora");
  });
});
