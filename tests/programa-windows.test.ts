import { describe, expect, it } from "vitest";
import { buscarPrograma, comoAbrir } from "@/lib/programa-windows";

const SHIM_NPM = `@ECHO off
GOTO start
:find_dp0
SET dp0=%~dp0
EXIT /b
:start
SETLOCAL
CALL :find_dp0

IF EXIST "%dp0%\\node.exe" (
  SET "_prog=%dp0%\\node.exe"
) ELSE (
  SET "_prog=node"
  SET PATHEXT=%PATHEXT:;.JS;=;%
)

endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*
`;

describe("comoAbrir", () => {
  it("corre directo el .js de un .cmd de npm, con el Node de Geeper y sin la consola", () => {
    const r = comoAbrir("C:\\Users\\ana\\AppData\\Roaming\\npm\\codex.cmd", ["exec", "hola & adiós"], { PATH: "x" }, {
      plataforma: "win32", leer: () => SHIM_NPM, node: "C:\\Geeper\\Geeper.exe",
    });
    expect(r.cmd).toBe("C:\\Geeper\\Geeper.exe");
    expect(r.args).toEqual(["C:\\Users\\ana\\AppData\\Roaming\\npm\\node_modules\\@openai\\codex\\bin\\codex.js", "exec", "hola & adiós"]);
    expect(r.env).toMatchObject({ PATH: "x", ELECTRON_RUN_AS_NODE: "1" });
  });

  it("no cambia nada fuera de Windows, con un .exe o con un .cmd que no entiende", () => {
    expect(comoAbrir("/usr/bin/codex", ["a"], {}, { plataforma: "linux" })).toEqual({ cmd: "/usr/bin/codex", args: ["a"], env: {} });
    expect(comoAbrir("C:\\bin\\claude.exe", ["a"], {}, { plataforma: "win32" }).cmd).toBe("C:\\bin\\claude.exe");
    expect(comoAbrir("C:\\bin\\raro.cmd", ["a"], {}, { plataforma: "win32", leer: () => "@echo hola" }).cmd).toBe("C:\\bin\\raro.cmd");
    expect(comoAbrir("C:\\bin\\falta.cmd", ["a"], {}, { plataforma: "win32", leer: () => { throw new Error("no existe"); } }).cmd).toBe("C:\\bin\\falta.cmd");
  });
});

describe("buscarPrograma", () => {
  it("en Windows prefiere ~/.local/bin, luego npm y el PATH, y el .exe antes que el .cmd", () => {
    const hay = new Set(["C:\\Users\\ana\\AppData\\Roaming\\npm\\claude.cmd", "C:\\herramientas\\claude.exe"]);
    const env = { APPDATA: "C:\\Users\\ana\\AppData\\Roaming", PATH: "C:\\herramientas;C:\\otra" };
    expect(buscarPrograma("claude", env, "C:\\Users\\ana", "win32", (r) => hay.has(r))).toBe("C:\\Users\\ana\\AppData\\Roaming\\npm\\claude.cmd");
    hay.add("C:\\Users\\ana\\.local\\bin\\claude.exe");
    expect(buscarPrograma("claude", env, "C:\\Users\\ana", "win32", (r) => hay.has(r))).toBe("C:\\Users\\ana\\.local\\bin\\claude.exe");
    expect(buscarPrograma("codex", env, "C:\\Users\\ana", "win32", (r) => hay.has(r))).toBeNull();
  });

  it("fuera de Windows no busca", () => {
    expect(buscarPrograma("claude", { PATH: "/usr/bin" }, "/home/ana", "linux", () => true)).toBeNull();
  });
});
