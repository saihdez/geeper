import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { integrarEncima } from "../scripts/shady/integrar";

let raiz: string;
const git = (...a: string[]) => execFileSync("git", a, { cwd: raiz, encoding: "utf8" }).trim();
const leer = (f: string) => readFileSync(path.join(raiz, f), "utf8");
const escribir = (f: string, t: string) => writeFileSync(path.join(raiz, f), t);
const lineas = (n: number, cambio?: [number, string]) => Array.from({ length: n }, (_, i) => (cambio && cambio[0] === i ? cambio[1] : `línea ${i}`)).join("\n") + "\n";

beforeEach(() => {
  raiz = mkdtempSync(path.join(os.tmpdir(), "shady-integrar-"));
  git("init", "-q", "-b", "principal");
  git("config", "user.email", "prueba@ejemplo.invalid");
  git("config", "user.name", "Prueba");
  escribir("a.txt", lineas(20));
  escribir("b.txt", "b\n");
  escribir("borrar.txt", "adiós\n");
  git("add", "-A");
  git("commit", "-q", "-m", "inicio");
  // La tarea: cambia el principio de a.txt, agrega nuevo.txt y borra borrar.txt.
  git("checkout", "-q", "-b", "tarea");
  escribir("a.txt", lineas(20, [1, "TAREA"]));
  escribir("nuevo.txt", "nuevo\n");
  git("rm", "-q", "borrar.txt");
  git("add", "-A");
  git("commit", "-q", "-m", "tarea");
  git("checkout", "-q", "principal");
});
afterEach(() => rmSync(raiz, { recursive: true, force: true }));

describe("integrarEncima", () => {
  it("junta la tarea con lo que otra sesión tiene sin guardar en el mismo archivo, sin guardarlo", async () => {
    escribir("a.txt", lineas(20, [18, "OTRA SESIÓN"]));
    expect(() => git("merge", "--no-ff", "--no-edit", "tarea")).toThrow();
    const r = await integrarEncima(raiz, "tarea", "Merge tarea");
    expect(r).toMatchObject({ ok: true, mezclados: ["a.txt"] });
    expect(leer("a.txt")).toContain("TAREA");
    expect(leer("a.txt")).toContain("OTRA SESIÓN");
    // El commit lleva sólo lo de la tarea; lo de la otra sesión sigue sin guardar.
    expect(git("show", "HEAD:a.txt")).toContain("TAREA");
    expect(git("show", "HEAD:a.txt")).not.toContain("OTRA SESIÓN");
    expect(git("status", "--porcelain")).toBe("M a.txt");
    expect(git("log", "-1", "--format=%P").split(" ")).toHaveLength(2);
    expect(leer("nuevo.txt")).toBe("nuevo\n");
    expect(existsSync(path.join(raiz, "borrar.txt"))).toBe(false);
  });

  it("respeta lo que otra sesión dejó preparado (git add) en el índice", async () => {
    escribir("a.txt", lineas(20, [18, "PREPARADO"]));
    git("add", "a.txt");
    const r = await integrarEncima(raiz, "tarea", "Merge tarea");
    expect(r.ok).toBe(true);
    expect(git("diff", "--cached", "--name-only")).toBe("a.txt");
    expect(git("show", ":a.txt")).toContain("TAREA");
    expect(git("show", ":a.txt")).toContain("PREPARADO");
    expect(git("diff", "--name-only")).toBe("");
  });

  it("no toca nada si lo sin guardar choca línea a línea", async () => {
    escribir("a.txt", lineas(20, [1, "OTRA"]));
    const antes = git("rev-parse", "HEAD");
    const r = await integrarEncima(raiz, "tarea", "Merge tarea");
    expect(r).toEqual({ ok: false, motivo: "choque", archivos: ["a.txt"] });
    expect(git("rev-parse", "HEAD")).toBe(antes);
    expect(leer("a.txt")).toContain("OTRA");
    expect(existsSync(path.join(raiz, "nuevo.txt"))).toBe(false);
  });

  describe("documentos con cambios pegados", () => {
    const base = "# Doc\n\nuno\ndos\ntres\n";
    const preparar = (archivo: string, deTarea: string, sinGuardar: string) => {
      escribir(archivo, base);
      git("add", "-A");
      git("commit", "-q", "-m", "doc");
      git("checkout", "-q", "-b", "vecina");
      escribir(archivo, deTarea);
      git("commit", "-q", "-am", "vecina");
      git("checkout", "-q", "principal");
      escribir(archivo, sinGuardar);
    };
    const reescribe = base.replace("dos\ntres", "DOS\nTRES");
    const agrega = `${base}\n## Nueva\n`;

    it("junta un párrafo reescrito con una sección agregada justo debajo", async () => {
      preparar("d.md", reescribe, agrega);
      expect(await integrarEncima(raiz, "vecina", "Merge")).toMatchObject({ ok: true, mezclados: ["d.md"] });
      expect(leer("d.md")).toBe("# Doc\n\nuno\nDOS\nTRES\n\n## Nueva\n");
      expect(git("show", "HEAD:d.md")).toBe(reescribe.trim());
      expect(git("status", "--porcelain")).toBe("M d.md");
    });

    it("también al revés: la tarea agrega y lo pendiente reescribe", async () => {
      preparar("d.md", agrega, reescribe);
      expect(await integrarEncima(raiz, "vecina", "Merge")).toMatchObject({ ok: true });
      expect(leer("d.md")).toBe("# Doc\n\nuno\nDOS\nTRES\n\n## Nueva\n");
    });

    it.each([
      ["los dos agregan en el mismo punto", "d.md", `${base}una\n`, agrega],
      ["los dos cambian la misma línea", "d.md", base.replace("tres", "3"), reescribe],
      ["es código", "d.ts", reescribe, agrega],
    ])("sigue avisando si %s", async (_n, archivo, deTarea, sinGuardar) => {
      preparar(archivo, deTarea, sinGuardar);
      expect(await integrarEncima(raiz, "vecina", "Merge")).toMatchObject({ ok: false, motivo: "choque", archivos: [archivo] });
      expect(leer(archivo)).toBe(sinGuardar);
    });
  });

  it("avisa de conflicto si la tarea choca con lo ya guardado", async () => {
    escribir("a.txt", lineas(20, [1, "GUARDADO"]));
    git("commit", "-q", "-am", "otro");
    const r = await integrarEncima(raiz, "tarea", "Merge tarea");
    expect(r).toMatchObject({ ok: false, motivo: "conflicto" });
    expect(git("status", "--porcelain")).toBe("");
  });

  it("sin nada sin guardar, deja la carpeta limpia como un merge normal", async () => {
    escribir("b.txt", "b cambiado por otra sesión\n");
    const r = await integrarEncima(raiz, "tarea", "Merge tarea");
    expect(r).toMatchObject({ ok: true, mezclados: [] });
    expect(git("status", "--porcelain")).toBe("M b.txt");
    expect(leer("a.txt")).toContain("TAREA");
  });
});
