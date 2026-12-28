import { describe, expect, it } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { anotar, anotarPedido, leerRecuerdo, olvidar } from "@/lib/programa-notas";
import { modoDe, notaDe, ordenDirecta } from "@/lib/programa-ordenes";
import { argsApp, argsChat, argsMcp, controlDe, instrucciones, recordatorio } from "@/lib/programa-chat-texto";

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
  it("si se pidió hablando, la respuesta es corta y para oírla, también en una conversación seguida", () => {
    expect(instrucciones("WordCraft", "/x", null, null, "tambien", { voz: true })).toContain("se lee en voz alta");
    expect(recordatorio({ voz: true, ensena: true }, "tambien")).toContain("un solo paso");
    expect(instrucciones("WordCraft", "/x")).not.toContain("se lee en voz alta");
  });
  it("al enseñar no puede cambiar el documento, y las notas van en las instrucciones", () => {
    const a = argsChat({ pedido: "hola", config: "/p/mcp.json", nombre: "PhotoCraft", carpeta: "/d", sesion: "s", nueva: true, ve: "tambien", ensena: true, notas: ["La letra es Inter"] });
    expect(a[a.indexOf("--allowedTools") + 1]).toBe("mcp__pantalla");
    expect(a[a.indexOf("--disallowedTools") + 1]).toBe("mcp__programa");
    const dicho = a[a.indexOf("--append-system-prompt") + 1]!;
    expect(dicho).toContain("- La letra es Inter");
    expect(dicho).not.toContain("Haz lo que pida");
  });
});

describe("lo que se entiende sin IA", () => {
  it("sólo las órdenes enteras y sin dudas son directas", () => {
    expect(ordenDirecta("¡Deshaz eso, por favor!")).toMatchObject({ teclas: "ctrl+z" });
    expect(ordenDirecta("Baja la página")).toMatchObject({ direccion: "abajo" });
    expect(ordenDirecta("Otra vez")).toBe("repetir");
    for (const t of ["Guarda una copia en PNG", "Baja el volumen", "sube", "Deshaz el recorte y ponlo más grande", "Selecciona todo el texto rojo"]) expect(ordenDirecta(t), t).toBeNull();
  });
  it("«recuerda que…» es una nota, salvo que pida hacer algo ahora", () => {
    expect(notaDe("Recuerda que la letra es Inter.")).toBe("la letra es Inter");
    expect(notaDe("¿Recuerdas qué letra era?")).toBeNull();
    expect(notaDe("Recuerda que el logo va arriba y ahora ponlo")).toBeNull();
  });
  it("sabe si quiere aprender o que se lo hagan", () => {
    for (const t of ["¿Dónde está el pincel?", "Enséñame por dónde empezar", "¿Cómo recorto una foto?", "How do I crop?", "Muéstrame el menú"]) expect(modoDe(t, "hacer"), t).toBe("ensenar");
    for (const t of ["Recorta la foto", "¿Qué tengo abierto?", "Ponle un título"]) expect(modoDe(t, "ensenar"), t).toBe("hacer");
    expect([modoDe("Listo, ¿y ahora?", "ensenar"), modoDe("Listo", "hacer")]).toEqual(["ensenar", "hacer"]);
  });
  it("recuerda pocas cosas por programa, sin claves, y se pueden quitar", () => {
    const base = mkdtempSync(path.join(os.tmpdir(), "geeper-notas-"));
    try {
      anotar("a", "La letra\n es Inter", base);
      anotar("a", "La letra es Inter", base);
      expect(leerRecuerdo("a", base).notas).toEqual(["La letra es Inter"]);
      expect(leerRecuerdo("b", base)).toEqual({ notas: [], pedidos: [] });
      expect(() => anotar("a", "la clave es sk-proj-abcdefghijklmnop1234", base)).toThrow(/claves/);
      for (const n of ["1", "2", "3", "4"]) anotar("a", n, base);
      expect(() => anotar("a", "5", base)).toThrow(/cinco/);
      olvidar("a", "1", base);
      expect(leerRecuerdo("a", base).notas).toHaveLength(4);
      for (const p of ["sí", "Crea un afiche rojo", "Exporta todo en PNG", "Crea un afiche rojo"]) anotarPedido("a", p, base);
      expect(leerRecuerdo("a", base).pedidos).toEqual(["Crea un afiche rojo", "Exporta todo en PNG"]);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });
});
