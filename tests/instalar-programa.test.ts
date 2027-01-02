import path from "node:path";
import { describe, expect, it } from "vitest";
import { datosPaquete, plataformaNpm, programaInstalado } from "@/lib/instalar-programa";

describe("instalar Claude Code y Codex desde Geeper", () => {
  it("elige el paquete de esta computadora", () => {
    expect(plataformaNpm("win32", "x64")).toBe("win32-x64");
    expect(plataformaNpm("darwin", "arm64")).toBe("darwin-arm64");
    expect(plataformaNpm("freebsd", "x64")).toBeNull();
    expect(datosPaquete("claude", "win32-x64", "2.1.351")).toBe("https://registry.npmjs.org/@anthropic-ai/claude-code-win32-x64/2.1.351");
    expect(datosPaquete("codex", "darwin-arm64", "0.178.0")).toBe("https://registry.npmjs.org/@openai/codex/0.178.0-darwin-arm64");
  });
  it("encuentra el programa ya instalado", () => {
    const dir = "/h/programas";
    const hay = new Set([path.join(dir, "claude", "package", "claude.exe"), path.join(dir, "codex", "package", "vendor", "x86_64-pc-windows-msvc", "bin", "codex.exe")]);
    const existe = (r: string) => hay.has(r);
    const listar = (r: string) => (r === path.join(dir, "codex", "package", "vendor") ? ["x86_64-pc-windows-msvc"] : []);
    expect(programaInstalado("claude", dir, "win32", existe, listar)).toBe(path.join(dir, "claude", "package", "claude.exe"));
    expect(programaInstalado("codex", dir, "win32", existe, listar)).toContain("codex.exe");
    expect(programaInstalado("claude", dir, "linux", existe, listar)).toBeNull();
  });
});

describe("cuentas repetidas", () => {
  it("entrar con la misma cuenta que la terminal no la duplica", async () => {
    const { cuentasRepetidas } = await import("@/servicios/cuentas-ia");
    const c = (id: string, correo: string | null, terminal = false, sesion = true) => ({ id, terminal, sesion, correo });
    expect(cuentasRepetidas([c("terminal", "admin@x.com", true), c("ab12", "Admin@x.com"), c("cd34", "otra@x.com")])).toEqual(["ab12"]);
    // La terminal se queda aunque aparezca después.
    expect(cuentasRepetidas([c("ab12", "a@x.com"), c("terminal", "a@x.com", true)])).toEqual(["ab12"]);
    // Sin correo o sin sesión no se junta nada.
    expect(cuentasRepetidas([c("terminal", null, true), c("ab12", null), c("cd34", "a@x.com", false, false), c("ef56", "a@x.com")])).toEqual([]);
  });
});

describe("tarea sin uso a mitad de camino", () => {
  it("sigue con la siguiente cuenta, salvo que la persona lo haya apagado", async () => {
    const { esSinUso, otrasCuentas } = await import("@/servicios/cuentas-lista");
    expect(esSinUso("You’ve hit your usage limit. Upgrade to Pro (https://chatgpt.com/explore/pro) or try again at 5:41 AM.")).toBe(true);
    const d = { usar: "terminal", saltar: true, sinTerminal: false, cuentas: [{ id: "ab12", nombre: "" }] };
    expect(otrasCuentas(d, ["terminal"])).toEqual(["ab12"]);
    expect(otrasCuentas(d, ["terminal", "ab12"])).toEqual([]);
    expect(otrasCuentas({ ...d, saltar: false }, ["terminal"])).toEqual([]);
  });
});
