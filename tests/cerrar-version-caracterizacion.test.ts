import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Corre scripts/opiniones/cerrar-version.ts (main) como proceso, con repos y datos temporales y el GitHub de mentira.
const RAIZ = path.resolve(__dirname, "..");
const TSX = path.join(RAIZ, "node_modules", ".bin", "tsx");
const SCRIPT = path.join(RAIZ, "scripts", "opiniones", "cerrar-version.ts");

let tmp: string;
let repo: string;
let datos: string;

const git = (...a: string[]) => execFileSync("git", a, { cwd: repo, encoding: "utf8", env: { ...process.env, GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" } }).trim();

function correr(args: string[], env: Record<string, string | undefined> = {}) {
  const r = spawnSync(TSX, [SCRIPT, ...args], {
    cwd: repo, encoding: "utf8", timeout: 60_000,
    env: { PATH: process.env.PATH, HOME: process.env.HOME, GEEPER_DATA: datos, GEEPER_BUZON_REPO: undefined, GEEPER_REPO_PUBLICO: undefined, ...env } as unknown as NodeJS.ProcessEnv,
  });
  return { codigo: r.status, salida: r.stdout, error: r.stderr };
}

const sembrar = () => {
  fs.writeFileSync(path.join(datos, "publico-falso.json"), JSON.stringify({ issues: [
    { number: 1, title: "idea", body: "", labels: ["aprobada", "lista-para-version"], state: "open", created_at: "2026-01-01T00:00:00Z" },
    { number: 2, title: "otra", body: "", labels: ["aprobada"], state: "open", created_at: "2026-01-01T00:00:00Z" },
  ] }));
  fs.writeFileSync(path.join(datos, "buzon-falso.json"), JSON.stringify({ issues: [
    { number: 1, title: "[idea] x", body: "hola", labels: ["tipo:idea", "estado:recibida", "publico:1"], state: "open", created_at: "2026-01-01T00:00:00Z" },
  ] }));
};

beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cerrar-version-"));
  repo = path.join(tmp, "repo");
  datos = path.join(tmp, "datos");
  fs.mkdirSync(repo);
  fs.mkdirSync(datos);
  git("init", "-q");
  git("commit", "-q", "--allow-empty", "-m", "uno\n\nRefs #1, #2");
  git("commit", "-q", "--allow-empty", "-m", "dos");
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe("cerrar-version main (caracterización)", () => {
  it("sin versión: uso", () => {
    const r = correr(["--falso"]);
    expect(r.codigo).toBe(1);
    expect(r.error).toContain("Uso: cerrar-version.ts <x.y.z> [--ensayo] [--desde <commit>]");
  });

  it("sin repos: pide las variables", () => {
    const r = correr(["0.1.2"]);
    expect(r.codigo).toBe(1);
    expect(r.error).toContain("Faltan GEEPER_BUZON_REPO y GEEPER_REPO_PUBLICO.");
  });

  it("--falso sin GEEPER_DATA", () => {
    const r = correr(["0.1.2", "--falso"], { GEEPER_DATA: undefined });
    expect(r.codigo).toBe(1);
    expect(r.error).toContain("--falso necesita GEEPER_DATA.");
  });

  it("--desde raro", () => {
    const r = correr(["0.1.2", "--falso", "--desde", "a b;c"]);
    expect(r.codigo).toBe(1);
    expect(r.error).toContain("--desde no parece un commit.");
  });

  it("ensayo: lista lo que haría y no cambia nada ni escribe el registro", () => {
    sembrar();
    const r = correr(["0.1.2", "--falso", "--ensayo"]);
    expect(r.codigo).toBe(0);
    expect(r.salida).toContain("Commits (últimos 300): #1 #2");
    expect(r.salida).toContain("publico #1: cerrado: ya está en la versión 0.1.2");
    expect(r.salida).toContain("buzon #1: hecha en 0.1.2");
    expect(r.salida).toContain("(ensayo: no se cambió nada)");
    expect(r.salida).not.toContain("publico #2");
    expect(fs.existsSync(path.join(datos, "opiniones-ultima-version.json"))).toBe(false);
    expect((JSON.parse(fs.readFileSync(path.join(datos, "publico-falso.json"), "utf8")) as { issues: { state: string }[] }).issues[0]!.state).toBe("open");
  });

  it("de verdad: cierra, anota y escribe el registro; la segunda vez parte del último commit", () => {
    sembrar();
    const r = correr(["0.1.2", "--falso"]);
    expect(r.codigo).toBe(0);
    expect(r.salida).toContain("publico #1: cerrado: ya está en la versión 0.1.2");
    const pub = (JSON.parse(fs.readFileSync(path.join(datos, "publico-falso.json"), "utf8")) as { issues: { state: string; labels: string[]; comentarios?: string[] }[] }).issues;
    expect(pub[0]).toMatchObject({ state: "closed", labels: ["aprobada", "version:0.1.2"], comentarios: ["Ya está en la versión 0.1.2."] });
    const buz = (JSON.parse(fs.readFileSync(path.join(datos, "buzon-falso.json"), "utf8")) as { issues: { state: string; labels: string[] }[] }).issues;
    expect(buz[0]!.state).toBe("closed");
    expect(buz[0]!.labels).toContain("estado:hecha");
    const registro = JSON.parse(fs.readFileSync(path.join(datos, "opiniones-ultima-version.json"), "utf8")) as { version: string; commit: string };
    expect(registro).toMatchObject({ version: "0.1.2", commit: git("rev-parse", "HEAD") });
    const otra = correr(["0.1.3", "--falso"]);
    expect(otra.salida).toContain(`Commits desde ${registro.commit.slice(0, 7)}: ningún Refs #N`);
    expect(otra.salida).toContain("Nada que cerrar (ningún issue con «lista-para-version» entre esos).");
  });

  it("--desde con un commit", () => {
    sembrar();
    const antes = git("rev-parse", "HEAD~1");
    const r = correr(["0.1.4", "--falso", "--ensayo", "--desde", antes]);
    expect(r.salida).toMatch(new RegExp(`^Commits desde ${antes.slice(0, 7)}: ningún Refs #N`));
  });
});
