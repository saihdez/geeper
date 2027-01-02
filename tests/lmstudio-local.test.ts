import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lms-"));
const registro = path.join(dir, "ordenes.log");
const programa = (nombre: string, cuerpo: string) => {
  const r = path.join(dir, nombre);
  fs.writeFileSync(r, `#!/usr/bin/env node\nconst fs = require("node:fs"), a = process.argv.slice(2);\n${cuerpo}`, { mode: 0o755 });
  return r;
};
// lms y curl de mentira: anotan las órdenes y contestan como LM Studio.
const anota = `fs.appendFileSync(${JSON.stringify(registro)}, a.join(" ") + "\\n");`;
process.env.GEEPER_LMS = programa("lms", `${anota}\nif (a[0] === "load" && a[1] === "falla") { console.error("sin memoria"); process.exit(1); }\nif (a[0] === "load") fs.writeFileSync(${JSON.stringify(path.join(dir, "carga"))}, a.join(" "));`);
process.env.GEEPER_LMS_CURL = programa(
  "curl",
  `if (a.includes("@-")) { const c = fs.readFileSync(0, "utf8"); ${anota.replace('a.join(" ")', "c")} const carga = fs.readFileSync(${JSON.stringify(path.join(dir, "carga"))}, "utf8"); if (carga.includes("load pesadisimo") || (carga.includes("load pesado") && !carga.includes("--gpu"))) { console.log(JSON.stringify({ error: { message: "Channel Error" } })); process.exit(0); } console.log(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] })); }`,
);
const { abrirLmStudio, preguntarLmStudio, SIN_MEMORIA_LMS } = await import("@/servicios/lmstudio-local");
const { nombreGguf, nombreLms, ordenar, rutaDe, soloDeLms } = await import("@/servicios/modelos-ia");
const ordenes = () => fs.readFileSync(registro, "utf8");

describe.skipIf(process.platform === "win32")("modelos de LM Studio", () => {
  it("carga el elegido, pide JSON y descarga al terminar", async () => {
    expect(await preguntarLmStudio("modelo-x", "hola", { timeout: 1000 })).toBe('{"ok":true}');
    const o = ordenes();
    expect(o).toContain("load modelo-x");
    expect(o).toContain('"reasoning_effort":"none"');
    expect(o.trim().split("\n").at(-1)).toBe("unload --all");
  });

  it("si no carga, devuelve null y deja la tarjeta libre", async () => {
    fs.rmSync(registro, { force: true });
    expect(await preguntarLmStudio("falla", "hola", { timeout: 1000 })).toBeNull();
    expect(ordenes().trim().split("\n").at(-1)).toBe("unload --all");
  });

  it("si el modelo se cae por memoria, lo carga otra vez con menos en la tarjeta; si tampoco, dice por qué", async () => {
    fs.rmSync(registro, { force: true });
    expect(await preguntarLmStudio("pesado", "hola", { timeout: 1000 })).toBe('{"ok":true}');
    expect(ordenes().match(/^load .*$/gm)).toEqual([expect.not.stringContaining("--gpu"), expect.stringContaining("--gpu 0.25")]);
    expect(ordenes().trim().split("\n").at(-1)).toBe("unload --all");
    const avisos: string[] = [];
    expect(await preguntarLmStudio("pesadisimo", "hola", { timeout: 1000, log: (l) => avisos.push(l) })).toBeNull();
    expect(avisos.at(-1)).toContain(SIN_MEMORIA_LMS);
    expect(ordenes().trim().split("\n").at(-1)).toBe("unload --all");
  });

  it("para una tarea larga queda cargado hasta cerrarlo, y si no carga deja la tarjeta libre", async () => {
    fs.rmSync(registro, { force: true });
    const signal = new AbortController().signal;
    const m = await abrirLmStudio("modelo-x", 64_000, signal);
    const r = await m.pedir({ messages: [] }, signal, 5000);
    expect(JSON.parse(r.texto).choices).toHaveLength(1);
    expect(ordenes()).toContain("load modelo-x --identifier modelo-x --context-length 64000");
    expect(ordenes().trim().split("\n").at(-1)).not.toBe("unload --all");
    await m.cerrar();
    expect(ordenes().trim().split("\n").at(-1)).toBe("unload --all");
    fs.rmSync(registro, { force: true });
    await expect(abrirLmStudio("falla", 64_000, signal)).rejects.toThrow("sin memoria");
    expect(ordenes().trim().split("\n").at(-1)).toBe("unload --all");
  });

  it("ofrece los sin censura con un nombre claro y no repite modelos", () => {
    expect(nombreLms("gemma-4-26b-a4b-it-uncensored-heretic")).toBe("Gemma 4 26B · sin censura");
    expect(nombreLms("huihui-qwen3.8-27b-abliterated")).toBe("Huihui Qwen3.8 27B · sin censura");
    const lista = soloDeLms(
      [{ clave: "qwen4-35b-a3b", archivo: "a.gguf" }, { clave: "repetido", archivo: "b.gguf" }, { clave: "nuevo", archivo: "c.gguf" }],
      ["b.gguf"],
      true,
    );
    expect(lista.map((m) => m.id)).toEqual(["lms:nuevo"]);
  });

  it("pone primero lo que mejor se acopla y nombra los GGUF sin tecnicismos", () => {
    const ids = ["ollama:x", "lms:gemma-4-e4b-it", "basalt:qwen4", "gguf:Qwen3.8-27B-UD-IQ3_S.gguf", "nube:rapido", "auto"].map((id) => ({ id, nombre: id }));
    expect(ordenar(ids, "rapido").map((o) => o.id).slice(0, 4)).toEqual(["auto", "nube:rapido", "gguf:Qwen3.8-27B-UD-IQ3_S.gguf", "basalt:qwen4"]);
    expect(ordenar(ids, "pensar").map((o) => o.id)[2]).toBe("basalt:qwen4");
    expect(nombreGguf("Qwen3.8-27B-UD-IQ3_S.gguf")).toBe("Qwen3.8 27B · rápido");
  });

  it("lo elegido en LM Studio no sale de la PC ni acepta opciones coladas", () => {
    const base = { nube: "rapido" as const, ollama: "gemma4:26b" };
    expect(rutaDe("lms:modelo-x", base)).toEqual({ gguf: "lms:modelo-x", ollama: "gemma4:26b" });
    expect(rutaDe("lms:--help", base)).toEqual(base);
  });
});
