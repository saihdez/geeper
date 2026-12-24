import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  carpetaCuenta, conCuentas, crearCuenta, elegir, entornoDeCuenta, esSinUso, leerLista, ordenDeUso, quitarCuenta, TERMINAL, visibles, volverTerminal,
} from "@/servicios/cuentas-lista";

let dir: string;
const antes = process.env.GEEPER_CONFIG;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-cuentas-"));
  process.env.GEEPER_CONFIG = dir;
});
afterEach(() => {
  if (antes === undefined) delete process.env.GEEPER_CONFIG;
  else process.env.GEEPER_CONFIG = antes;
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("cuentas de Claude y ChatGPT", () => {
  it("sin archivo: sólo la de la terminal, que se usa primero", () => {
    const d = leerLista().claude;
    expect(visibles(d).map((c) => c.id)).toEqual([TERMINAL]);
    expect(ordenDeUso(d)).toEqual([TERMINAL]);
    expect(entornoDeCuenta("claude", TERMINAL)).toEqual({});
  });

  it("una cuenta nueva tiene su carpeta y su variable; la de la terminal nunca se toca", () => {
    const id = crearCuenta("claude");
    expect(fs.existsSync(carpetaCuenta("claude", id))).toBe(true);
    expect(entornoDeCuenta("claude", id)).toEqual({ CLAUDE_CONFIG_DIR: carpetaCuenta("claude", id) });
    expect(entornoDeCuenta("chatgpt", id)).toEqual({ CODEX_HOME: carpetaCuenta("chatgpt", id) });
    quitarCuenta("claude", TERMINAL);
    expect(visibles(leerLista().claude).map((c) => c.id)).toEqual([id]);
    volverTerminal("claude");
    expect(visibles(leerLista().claude).map((c) => c.id)).toEqual([TERMINAL, id]);
  });

  it("quitar una cuenta de Geeper borra sólo su carpeta y, si era la elegida, pasa a la siguiente", () => {
    const id = crearCuenta("chatgpt");
    elegir("chatgpt", { usar: id });
    expect(ordenDeUso(leerLista().chatgpt)).toEqual([id, TERMINAL]);
    quitarCuenta("chatgpt", id);
    expect(fs.existsSync(carpetaCuenta("chatgpt", id))).toBe(false);
    expect(leerLista().chatgpt.usar).toBe(TERMINAL);
  });

  it("sin «saltar», sólo la elegida", () => {
    const id = crearCuenta("claude");
    elegir("claude", { usar: id, saltar: false });
    expect(ordenDeUso(leerLista().claude)).toEqual([id]);
    elegir("claude", { usar: "no-existe" });
    expect(leerLista().claude.usar).toBe(id);
  });

  it("reconoce cuando una cuenta se quedó sin uso, y nada más", () => {
    for (const m of ["Claude AI usage limit reached|1734000000", "You've hit your usage limit. Upgrade or try again at 5:00 PM", "429 Too Many Requests", "Rate limit exceeded"]) expect(esSinUso(m), m).toBe(true);
    for (const m of ["respuesta vacía", "No such file or directory", "Invalid model"]) expect(esSinUso(m), m).toBe(false);
  });

  it("salta a la siguiente cuenta sólo si la primera se quedó sin uso", async () => {
    const id = crearCuenta("claude");
    const probadas: string[] = [];
    const r = await conCuentas("claude", async (_env, cuenta) => {
      probadas.push(cuenta);
      if (cuenta === TERMINAL) throw new Error("You've hit your usage limit");
      return "ok";
    });
    expect(r).toBe("ok");
    expect(probadas).toEqual([TERMINAL, id]);
    await expect(conCuentas("claude", async () => { throw new Error("Invalid model"); })).rejects.toThrow("Invalid model");
  });
});
