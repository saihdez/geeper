import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * El servicio de ShadyAI arranca solo al importarse, así que se prueba como un proceso aparte:
 * con un HOME de mentira (sus tareas y su clave quedan ahí) y su propio puerto.
 */
const TOKEN = "t".repeat(64);
let casa = "";
let puerto = 0;
let hijo: ChildProcess | undefined;

const puertoLibre = () =>
  new Promise<number>((ok) => {
    const s = net.createServer().listen(0, "127.0.0.1", () => {
      const p = (s.address() as net.AddressInfo).port;
      s.close(() => ok(p));
    });
  });

async function llamar(metodo: string, ruta: string, cuerpo?: unknown, conToken = true): Promise<{ estado: number; cuerpo: unknown }> {
  const r = await fetch(`http://127.0.0.1:${puerto}${ruta}`, {
    method: metodo,
    headers: { "content-type": "application/json", ...(conToken ? { "x-shady-token": TOKEN } : {}) },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  });
  return { estado: r.status, cuerpo: await r.json() };
}

const tarea = (id: string, extra: object) => ({ id, repo: "geeper", rama: "r", worktree: path.join(casa, "no-existe"), base: "b", ramaBase: "main", sesion: "s", modelo: "claude:sonnet", pedidos: ["haz algo"], estado: "lista", eventos: [{ tipo: "texto", texto: "uno" }, { tipo: "texto", texto: "dos" }], creada: "2026-12-17T00:00:00.000Z", ...extra });

beforeAll(async () => {
  casa = mkdtempSync(path.join(os.tmpdir(), "shady-servidor-"));
  mkdirSync(path.join(casa, ".config", "geeper"), { recursive: true });
  writeFileSync(path.join(casa, ".config", "geeper", "shady.token"), `${TOKEN}\n`, { mode: 0o600 });
  const dir = path.join(casa, ".local", "share", "shady", "tareas");
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "tareaa.json"), JSON.stringify(tarea("tareaa", {})));
  writeFileSync(path.join(dir, "tareapc.json"), JSON.stringify(tarea("tareapc", { pc: true, repo: "esta-pc" })));
  puerto = await puertoLibre();
  hijo = spawn(path.join(process.cwd(), "node_modules", ".bin", "tsx"), ["scripts/shady/servidor.ts"], {
    cwd: process.cwd(),
    env: { ...process.env, HOME: casa, GEEPER_CONFIG: path.join(casa, ".config", "geeper"), SHADY_PUERTO: String(puerto), GEEPER_ESCRITORIO: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise<void>((ok, mal) => {
    const t = setTimeout(() => mal(new Error("El servicio no arrancó a tiempo.")), 40_000);
    hijo!.stdout!.on("data", (b: Buffer) => {
      if (b.toString().includes("escuchando")) { clearTimeout(t); ok(); }
    });
    hijo!.on("exit", (c) => { clearTimeout(t); mal(new Error(`El servicio salió con ${c}.`)); });
  });
}, 60_000);

afterAll(() => {
  hijo?.kill("SIGKILL");
  if (casa) rmSync(casa, { recursive: true, force: true });
});

describe("el servicio de ShadyAI: el enrutador de pedidos", () => {
  it("sin la clave rechaza, y la clave abre", async () => {
    expect((await llamar("GET", "/tareas", undefined, false)).estado).toBe(401);
    expect((await llamar("GET", "/repos")).estado).toBe(200);
  });

  it("reparte cada ruta a lo suyo (huella de estados y cuerpos)", async () => {
    const pruebas: [string, string, unknown?][] = [
      ["GET", "/estado"],
      ["POST", "/charla/voto", { rid: "no es un uuid", voto: 1 }],
      ["POST", "/charla/voto", { rid: "6f1b1c0e-1c2d-4f6a-9b1a-0a1b2c3d4e5f", voto: 1 }],
      ["POST", "/charla", {}],
      ["POST", "/repos/quitar", {}],
      ["GET", "/mapas/nada/no-existe"],
      ["GET", "/otra-cosa"],
      ["GET", "/tareas"],
      ["GET", "/tareas/no-hay"],
      ["GET", "/tareas/tareaa"],
      ["GET", "/tareas/tareaa?desde=1"],
      ["GET", "/tareas/tareaa/diff-no"],
      ["GET", "/tareas/tareapc/diff"],
      ["POST", "/tareas/tareapc/integrar"],
      ["POST", "/tareas/tareapc/probar"],
      ["POST", "/tareas/tareaa/integrar"],
      ["POST", "/tareas/tareaa/detener"],
      ["POST", "/tareas/tareaa/parar-prueba"],
      ["POST", "/tareas", {}],
      ["POST", "/tareas", { modo: "otro", repo: "geeper", pedido: "haz algo" }],
      ["POST", "/tareas", { modo: "cambiar", repo: "esta-pc", pedido: "haz algo" }],
      ["POST", "/pc/tareas", { modo: "cambiar", repo: "geeper", pedido: "haz algo" }],
      ["POST", "/tareas", { modo: "cambiar", repo: "geeper", pedido: "haz algo", tarea: "tareapc" }],
      ["POST", "/pc/tareas", { modo: "cambiar", repo: "esta-pc", pedido: "haz algo", tarea: "tareaa" }],
      ["DELETE", "/tareas/tareaa"],
    ];
    const huella: string[] = [];
    for (const [m, r, c] of pruebas) {
      const res = await llamar(m, r, c);
      // /estado y /repos cambian con el equipo: de ellos sólo importa el estado.
      huella.push(`${m} ${r} ${res.estado} ${r === "/estado" ? "" : JSON.stringify(res.cuerpo).slice(0, 160)}`);
    }
    expect(huella).toMatchSnapshot();
    expect(((await llamar("GET", "/tareas/tareaa?desde=1")).cuerpo as { nuevos: unknown[] }).nuevos).toHaveLength(1);
  });
});

it("detecta un producto, respeta quitar y permite volver a agregarlo sin tocar la carpeta", async () => {
  const ruta = path.join(casa, "dev", "dimerso", "products", "demo");
  mkdirSync(ruta, { recursive: true });
  const git = (...args: string[]) => execFileSync("git", args, { cwd: ruta, stdio: "ignore" });
  git("init", "-q");
  git("config", "user.name", "Prueba");
  git("config", "user.email", "prueba@example.invalid");
  git("commit", "--allow-empty", "-m", "base");
  git("remote", "add", "origin", "git@github.com:dimerso-global/demo.git");
  const mapas = async () => ((await llamar("GET", "/mapas")).cuerpo as { repos: { repo: string }[] }).repos.map(r => r.repo);
  expect(await mapas()).toEqual(["demo"]);
  expect((await llamar("POST", "/repos/quitar", { nombre: "demo" })).estado).toBe(200);
  expect(await mapas()).toEqual([]);
  const sugeridos = async () => ((await llamar("GET", "/repos")).cuerpo as { sugeridos: { nombre: string }[] }).sugeridos.map(r => r.nombre);
  expect(await sugeridos()).toEqual(["demo"]);
  git("checkout", "--detach");
  expect(await sugeridos()).toEqual([]);
  expect((await llamar("POST", "/repos", { ruta })).estado).toBe(400);
  git("checkout", "-");
  git("remote", "set-url", "origin", "https://github.com/tercero/demo.git");
  expect(await sugeridos()).toEqual([]);
  const agregado = await llamar("POST", "/repos", { ruta });
  expect(agregado.estado).toBe(200);
  expect(agregado.cuerpo).toMatchObject({ activos: [{ nombre: "demo", manual: true }] });
  expect(await mapas()).toEqual(["demo"]);
});

it("solo con la clave permite instalar, consultar y quitar elementos del catálogo", async () => {
  const pedido = { accion: "instalar", ids: ["tdd", "founder-marketing"] };
  expect((await llamar("POST", "/packs", pedido, false)).estado).toBe(401);
  expect((await llamar("POST", "/packs", { ...pedido, ids: ["otra"] })).estado).toBe(400);
  expect((await llamar("POST", "/packs", pedido)).estado).toBe(200);
  expect((await llamar("GET", "/packs")).cuerpo).toMatchObject({ skills: expect.arrayContaining(pedido.ids.map((nombre) => expect.objectContaining({ nombre, elegida: true }))) });
  expect((await llamar("POST", "/packs", { ...pedido, accion: "quitar" })).cuerpo).toMatchObject({ skills: expect.not.arrayContaining([expect.objectContaining({ elegida: true })]) });
});
