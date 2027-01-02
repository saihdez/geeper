import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// La base no se toca: «hay una tarea corriendo» se contesta aquí.
const corriendo = { n: 0 };
vi.mock("@/lib/db", () => ({ db: { trabajo: { count: async () => corriendo.n } } }));

import { leerNovedades, motivoDelChoque, tituloLegible, necesitaInstalar, necesitaReiniciar, remotoHttps } from "@/lib/actualizar-geeper";

describe("actualizar Geeper: reglas", () => {
  it("reinicia sólo si cambia algo que se lee al arrancar", () => {
    expect(necesitaReiniciar(["src/lib/cola.ts", "docs/DECISIONES.md"])).toBe(false);
    expect(necesitaReiniciar(["src/x.ts", "pnpm-lock.yaml"])).toBe(true);
    expect(necesitaReiniciar(["prisma/schema.prisma"])).toBe(true);
    expect(necesitaReiniciar(["scripts/en-vivo.ts"])).toBe(true);
    expect(necesitaReiniciar(["otro/package.json"])).toBe(false);
    expect(necesitaInstalar(["package.json"])).toBe(true);
    expect(necesitaInstalar(["prisma/schema.prisma"])).toBe(false);
  });

  it("trae por https desde un remoto de GitHub por SSH", () => {
    expect(remotoHttps("git@github.com:saihdez/geeper.git\n")).toBe("https://github.com/saihdez/geeper.git");
    expect(remotoHttps("https://github.com/a/b")).toBe("https://github.com/a/b.git");
    expect(remotoHttps("git@gitlab.com:a/b.git")).toBeNull();
  });

  it("los títulos se leen como frases", () => {
    expect(tituloLegible("feat(apps): los programas se abren dentro")).toBe("Los programas se abren dentro");
    expect(tituloLegible("fix!: arreglo")).toBe("Arreglo");
    expect(tituloLegible("Sin prefijo")).toBe("Sin prefijo");
  });

  it("lee las novedades y explica los choques sin jerga", () => {
    expect(leerNovedades("abc1234\tfeat: algo\t2026-12-15T10:00:00Z\n")).toEqual([{ hash: "abc1234", titulo: "Algo", fecha: "2026-12-15T10:00:00Z" }]);
    expect(motivoDelChoque("", ["src/a.ts"])).toMatch(/chocan.*src\/a\.ts/);
    expect(motivoDelChoque("error: Your local changes to the following files would be overwritten by merge:\n\tsrc/b.ts\nPlease commit", [])).toMatch(/sin guardar en src\/b\.ts/);
  });
});

describe("actualizar Geeper: con repos de git de mentira", () => {
  let dir = "";
  let local = "";
  let otro = "";
  const g = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "p", GIT_AUTHOR_EMAIL: "p@p", GIT_COMMITTER_NAME: "p", GIT_COMMITTER_EMAIL: "p@p" } }).trim();
  const subir = (archivo: string, texto: string, mensaje: string) => {
    writeFileSync(path.join(otro, archivo), texto);
    g(otro, "add", "-A");
    g(otro, "commit", "-qm", mensaje);
    g(otro, "push", "-q", "origin", "HEAD:principal");
  };

  beforeEach(() => {
    dir = mkdtempSync(path.join(os.tmpdir(), "geeper-actualizar-"));
    const origen = path.join(dir, "origen.git");
    g(dir, "init", "-q", "--bare", "-b", "principal", origen);
    otro = path.join(dir, "otro");
    g(dir, "clone", "-q", origen, otro);
    g(otro, "checkout", "-q", "-b", "principal");
    subir("a.txt", "uno\n", "inicio");
    local = path.join(dir, "local");
    g(dir, "clone", "-q", "-b", "principal", origen, local);
    g(local, "config", "user.name", "p");
    g(local, "config", "user.email", "p@p");
    // Como Geeper en vivo: commits de aquí que no se subieron.
    writeFileSync(path.join(local, "aqui.txt"), "de aquí\n");
    g(local, "add", "-A");
    g(local, "commit", "-qm", "de aquí");
    vi.stubEnv("GEEPER_ACTUALIZAR_REPO", local);
    vi.stubEnv("NODE_ENV", "development");
    corriendo.n = 0;
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  });

  it("avisa lo que llegó y lo junta con lo de aquí sin perder nada", async () => {
    subir("b.txt", "nuevo\n", "feat: algo nuevo");
    const m = await import("@/lib/actualizar-geeper");
    const e = await m.estadoActualizacion(true);
    expect(e).toMatchObject({ puede: true, cuantas: 1, reinicia: false, error: null });
    expect(e.novedades[0]?.titulo).toBe("Algo nuevo");
    await expect(m.actualizarGeeper()).resolves.toEqual({ fin: "listo", cuantas: 1 });
    expect(readFileSync(path.join(local, "b.txt"), "utf8")).toBe("nuevo\n");
    expect(existsSync(path.join(local, "aqui.txt"))).toBe(true);
    expect(g(local, "rev-list", "--count", "HEAD..@{u}")).toBe("0");
    expect((await m.estadoActualizacion(true)).cuantas).toBe(0);
  });

  it("si choca con cambios de aquí, no cambia nada y lo dice", async () => {
    writeFileSync(path.join(local, "a.txt"), "aquí\n");
    g(local, "commit", "-qam", "cambio aquí");
    subir("a.txt", "allá\n", "cambio allá");
    const m = await import("@/lib/actualizar-geeper");
    const antes = g(local, "rev-parse", "HEAD");
    await expect(m.actualizarGeeper()).rejects.toThrow(/chocan/);
    expect(g(local, "rev-parse", "HEAD")).toBe(antes);
    expect(existsSync(path.join(local, ".git", "MERGE_HEAD"))).toBe(false);
    expect(readFileSync(path.join(local, "a.txt"), "utf8")).toBe("aquí\n");
  });

  it("no pisa cambios sin guardar", async () => {
    subir("a.txt", "allá\n", "cambio allá");
    writeFileSync(path.join(local, "a.txt"), "sin guardar\n");
    const m = await import("@/lib/actualizar-geeper");
    await expect(m.actualizarGeeper()).rejects.toThrow(/sin guardar|medio guardar/);
    expect(readFileSync(path.join(local, "a.txt"), "utf8")).toBe("sin guardar\n");
  });

  it("si hay que reiniciar y hay una tarea corriendo, espera", async () => {
    subir("package.json", "{}\n", "chore: dependencias");
    corriendo.n = 1;
    const m = await import("@/lib/actualizar-geeper");
    expect((await m.estadoActualizacion(true)).reinicia).toBe(true);
    const antes = g(local, "rev-parse", "HEAD");
    await expect(m.actualizarGeeper()).rejects.toThrow(/termine lo que está en marcha/);
    expect(g(local, "rev-parse", "HEAD")).toBe(antes);
  });
});
