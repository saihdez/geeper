import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { confirmarCopia, diff } from "../scripts/shady/copia";
import { probar, urlPrueba } from "../scripts/shady/prueba";

let worktree: string;
const git = (...args: string[]) => execFileSync("git", ["-c", "core.hooksPath=/dev/null", ...args], { cwd: worktree, encoding: "utf8", stdio: "pipe" }).trim();
const escribir = (texto: string) => writeFileSync(path.join(worktree, "a.txt"), texto);

beforeEach(() => {
  worktree = mkdtempSync(path.join(os.tmpdir(), "shady-copia-"));
  git("init", "-b", "main");
  git("config", "user.name", "Prueba");
  git("config", "user.email", "prueba@example.com");
  git("config", "commit.gpgsign", "false");
  escribir("base\n");
  git("add", "-A");
  git("commit", "-m", "base");
});
afterEach(() => rmSync(worktree, { recursive: true, force: true }));

it("muestra también los archivos nuevos y recorta un cambio enorme", async () => {
  const base = git("rev-parse", "HEAD");
  writeFileSync(path.join(worktree, "nuevo.txt"), "hola\n");
  expect(await diff({ worktree, base })).toContain("+hola");
  writeFileSync(path.join(worktree, "nuevo.txt"), "x".repeat(210_000));
  expect(await diff({ worktree, base })).toMatch(/\[…recortado\]$/);
});

it("guarda lo pendiente una sola vez", async () => {
  escribir("cambio\n");
  await confirmarCopia({ worktree }, "chore: prueba");
  await confirmarCopia({ worktree }, "chore: vacío");
  expect(git("log", "--format=%s")).toBe("chore: prueba\nbase");
  expect(git("status", "--porcelain")).toBe("");
});

it("no guarda un choque sin resolver", async () => {
  git("checkout", "-b", "otra");
  escribir("otra\n");
  git("commit", "-am", "otra");
  git("checkout", "main");
  escribir("mia\n");
  git("commit", "-am", "mia");
  expect(() => git("merge", "otra")).toThrow();
  await expect(confirmarCopia({ worktree }, "chore: prueba")).rejects.toThrow("Quedaron choques sin resolver");
  expect(git("log", "-1", "--format=%s")).toBe("mia");
});

it("«Probar ahora» rechaza otros repos y copias que ya no están", async () => {
  await expect(probar({ id: "a", repo: "otro", worktree })).rejects.toThrow("sólo está para Geeper");
  await expect(probar({ id: "a", repo: "geeper", worktree: path.join(worktree, "falta") })).rejects.toThrow("Ya no está la copia");
  expect(urlPrueba("a")).toBeUndefined();
});
