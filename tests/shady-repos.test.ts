import { execFileSync, spawnSync } from "node:child_process";
import { closeSync, mkdtempSync, openSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as proceso from "../src/lib/proceso";
import { propioPorOrigen, impedimentoGit, impedimentoTarea, reposParaMapas } from "../scripts/shady/repos";

let dir: string;
const git = (...args: string[]) => execFileSync("git", args, { cwd: dir, stdio: "ignore" });

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "shady-repos-"));
  vi.stubEnv("HOME", dir);
  vi.stubEnv("GIT_CONFIG_GLOBAL", "/dev/null");
  vi.stubEnv("GIT_CONFIG_NOSYSTEM", "1");
  for (const rol of ["AUTHOR", "COMMITTER"]) {
    for (const campo of ["EMAIL", "NAME"]) vi.stubEnv(`GIT_${rol}_${campo}`, undefined);
  }
  git("init", "-q");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

it("descarta el repo sin identidad, con solo autor o sin historial", async () => {
  // El entorno aislado permite archivos temporales pero no tuberías entre procesos.
  vi.spyOn(proceso, "correr").mockImplementation(async (cmd, args, op) => {
    const salida = path.join(dir, "salida");
    const fd = openSync(salida, "w");
    try {
      const r = spawnSync(cmd, args, { cwd: op?.cwd, stdio: ["ignore", fd, "ignore"] });
      if (r.error) throw r.error;
      return { codigo: r.status ?? -1, stdout: readFileSync(salida, "utf8"), stderr: "" };
    } finally {
      closeSync(fd);
    }
  });
  expect(await reposParaMapas({ externo: dir }, { externo: dir })).toEqual({});
  vi.stubEnv("GIT_AUTHOR_NAME", "Prueba");
  vi.stubEnv("GIT_AUTHOR_EMAIL", "prueba@example.invalid");
  expect(await impedimentoGit(dir)).toContain("correo");
  git("config", "user.name", "Prueba");
  git("config", "user.email", "prueba@example.invalid");
  expect(await impedimentoGit(dir)).toContain("guardado");
  git("commit", "--allow-empty", "-m", "base");
  expect(await impedimentoGit(dir)).toBeNull();
  git("checkout", "--detach");
  expect(await impedimentoGit(dir)).toContain("rama activa");
  expect(await reposParaMapas({ geeper: dir }, {}, dir)).toEqual({});
});

it("solo comprueba Geeper y las rutas elegidas que siguen activas", async () => {
  const ruta = path.join(dir, ".git");
  const correr = vi.spyOn(proceso, "correr").mockResolvedValue({ codigo: 0, stdout: ruta + "\n" + ruta + "\nabc", stderr: "" });
  const activos = { geeper: dir, mio: dir, descubierto: dir, cambiado: dir };
  const elegidos = { mio: dir, quitado: dir, cambiado: "/otra" };
  expect(await reposParaMapas(activos, elegidos, dir)).toEqual({ geeper: dir, mio: dir });
  expect(correr).toHaveBeenCalledTimes(6);
  expect(await reposParaMapas({ geeper: dir }, {}, "/otra")).toEqual({});
});

it("excluye una copia sin acceso a los objetos compartidos", async () => {
  vi.spyOn(proceso, "correr").mockResolvedValue({ codigo: 0, stdout: dir + "\n" + dir + "\nabc", stderr: "" });
  expect(await reposParaMapas({ mio: dir }, { mio: dir })).toEqual({});
});

it("una tarea solo corresponde a su repo, su rama de trabajo y su rama de destino", async () => {
  git("config", "user.name", "Prueba");
  git("config", "user.email", "prueba@example.invalid");
  git("commit", "--allow-empty", "-m", "base");
  git("branch", "-M", "principal");
  const tarea = { worktree: path.join(dir, "copia"), rama: "shady/prueba", ramaBase: "principal" };
  git("worktree", "add", "-b", tarea.rama, tarea.worktree);
  expect(await impedimentoTarea(dir, tarea)).toBeNull();
  expect(await impedimentoTarea(dir, { ...tarea, ramaBase: "HEAD" })).toContain("activa");
  expect(await impedimentoTarea(dir, { ...tarea, rama: "otra" })).toContain("originales");
  git("checkout", "-b", "nueva");
  expect(await impedimentoTarea(dir, tarea)).toContain("principal");
  const otro = path.join(dir, "otro");
  git("clone", "-b", "principal", dir, otro);
  expect(await impedimentoTarea(otro, tarea)).toContain("originales");
});

it("reconoce la cuenta de GitHub y limita la organización a su espacio de trabajo", () => {
  const producto = path.join(dir, "dev", "dimerso", "products", "demo");
  expect(propioPorOrigen("git@github.com:Persona/demo.git", "persona", dir)).toBe(true);
  expect(propioPorOrigen("https://github.com/dimerso-global/demo", "", producto)).toBe(true);
  expect(propioPorOrigen("https://github.com/dimerso-global/demo", "", dir)).toBe(false);
  for (const remoto of ["https://github.com/otra/demo", "https://github.com/persona2/demo",
    "git@github.com.ejemplo:persona/demo", "https://github.com/persona/demo\nhttps://github.com/otra/demo", ""]) {
    expect(propioPorOrigen(remoto, "persona", producto)).toBe(false);
  }
});
