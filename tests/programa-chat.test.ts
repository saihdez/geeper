import { describe, expect, it } from "vitest";
import { argsApp, argsChat, argsMcp, controlDe } from "@/lib/programa-chat-texto";

const o = { clave: "/p/clave", carpeta: "/d/programas" };

describe("asistente de programas", () => {
  it("lee de la ayuda del CLI cómo engancharse a la app abierta", () => {
    expect(controlDe("--bridge <127.0.0.1:PORT>\n--control-token-file\n--automation-read-root")).toEqual({ puente: "--bridge", clave: true, carpetas: true });
    expect(controlDe("usage: x mcp [--connect PORT]")).toEqual({ puente: "--connect", clave: false, carpetas: false });
    expect(controlDe("--attach <PORT>  Attach to the app")?.puente).toBe("--attach");
    expect(controlDe("usage: x mcp [--sample]")).toBeNull();
  });
  it("abre la app y el puente con las mismas opciones", () => {
    const c = { puente: "--bridge" as const, clave: true, carpetas: true };
    expect(argsApp(c, 4000, o)).toEqual(["--control", "4000", "--control-token-file", "/p/clave", "--automation-read-root", "/d/programas", "--automation-write-root", "/d/programas"]);
    expect(argsMcp(c, 4000, o)).toEqual(["mcp", "--bridge", "127.0.0.1:4000", "--control-token-file", "/p/clave"]);
    expect(argsMcp({ puente: "--connect", clave: false, carpetas: true }, 4000, o)).toEqual(["mcp", "--connect", "4000"]);
  });
  it("Claude sólo tiene las herramientas del programa abierto", () => {
    const a = argsChat({ pedido: "hola", config: "/p/mcp.json", nombre: "PhotoCraft", carpeta: "/d", sesion: "s", nueva: true });
    expect(a).toContain("--strict-mcp-config");
    expect(a[a.indexOf("--tools") + 1]).toBe("");
    expect(a[a.indexOf("--allowedTools") + 1]).toBe("mcp__programa");
    expect(a).not.toContain("--dangerously-skip-permissions");
    expect(a.slice(-2)).toEqual(["--session-id", "s"]);
  });
  it("ve y usa la pantalla sólo si el programa está dentro de Geeper", () => {
    const con = (ve?: "tambien" | "solo") => argsChat({ pedido: "hola", config: "/p/mcp.json", nombre: "LoopCraft", carpeta: "/d", sesion: "s", nueva: true, ve });
    const permitidas = (a: string[]) => a[a.indexOf("--allowedTools") + 1];
    expect(permitidas(con("tambien"))).toBe("mcp__programa,mcp__pantalla");
    expect(permitidas(con("solo"))).toBe("mcp__pantalla");
    expect(con().join(" ")).not.toContain("«pantalla»");
    expect(con("solo").join(" ")).not.toContain("«programa»");
  });
});
