import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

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
  const mapa = path.join(casa, "mapa-falso");
  writeFileSync(mapa, `#!/bin/sh
test "$2" = --check && test -d "$ARCHIFY_MAPAS_DIR/$4/ultimo" || exit 1
mkdir -p "$ARCHIFY_MAPAS_DIR/$4/check"
n=$(cat "$1/avisos" 2>/dev/null || echo 18)
node -e 'console.log(JSON.stringify({diagnostics:Array.from({length:Number(process.argv[1])},(_,i)=>({id:String(i),code:"complexity/function",severity:"warning",subject:{file:"archivo.ts",function:"f"+i}}))}))' "$n" > "$ARCHIFY_MAPAS_DIR/$4/check/findings.json"
`, { mode: 0o755 });
  const claude = path.join(casa, "claude-falso");
  writeFileSync(claude, `#!/bin/sh
case "$2" in
  *"Lote 1 "*) echo 10 > avisos;;
  *"Lote 2 "*) echo 0 > avisos;;
  *ajuste-siguiente*) printf "%s" "$2" > "$HOME/contexto"; echo nuevo >> ajuste.txt;;
  *pedido-anterior*) echo anterior > ajuste.txt;;
esac
case "$*" in *espera-inicial*)
  for i in $(seq 1 150); do test -f "$HOME/seguir" && break; sleep 0.05; done;;
esac
echo '{"type":"result","subtype":"success","result":"listo"}'
`, { mode: 0o755 });
  // Codex de mentira: guarda con qué lo llaman y desde dónde.
  const codex = path.join(casa, "codex-falso");
  writeFileSync(codex, `#!/bin/sh
case "$*" in *exec*) pwd > "$HOME/codex-llamada"; printf "%s\\n" "$@" >> "$HOME/codex-llamada"; cat >> "$HOME/codex-llamada";; esac
echo '{"type":"thread.started","thread_id":"hilo-1"}'
echo '{"type":"item.completed","item":{"type":"agent_message","text":"instalado"}}'
echo '{"type":"turn.completed","usage":{"input_tokens":1,"output_tokens":1}}'
`, { mode: 0o755 });
  // Sin el comando tsx: enciende un segundo proceso que quedaría vivo tras el SIGKILL del final.
  hijo = spawn(process.execPath, ["--import", "tsx", "scripts/shady/servidor.ts"], {
    cwd: process.cwd(),
    env: { ...process.env, GEEPER_CLAUDE: claude, GEEPER_CHATGPT: codex, ARCHIFY_MAPA: mapa, HOME: casa, GEEPER_CONFIG: path.join(casa, ".config", "geeper"), SHADY_PUERTO: String(puerto), GEEPER_ESCRITORIO: "1" },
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

  it("rechaza los pedidos de cambio y de repos que no puede atender, con su motivo", async () => {
    const base = { modo: "cambiar", repo: "geeper", pedido: "haz algo" };
    const casos: [string, string, unknown, number, string][] = [
      ["POST", "/tareas", { ...base, tarea: "nohaynada" }, 404, "No existe esa tarea."],
      ["POST", "/tareas", { ...base, tarea: "tareaa", arreglarMapa: true }, 400, "Arreglar todo requiere una nueva tarea en un repositorio."],
      ["POST", "/tareas", { ...base, tarea: "tareaa", continuarIntegrada: true }, 409, "Solo puedes continuar una sesión integrada del mismo repositorio."],
      ["GET", "/repos/publicar?repo=no-existe", undefined, 409, "No conozco ese repo."],
    ];
    for (const [m, r, c, estado, error] of casos) {
      const res = await llamar(m, r, c);
      expect([res.estado, (res.cuerpo as { error?: string }).error]).toEqual([estado, error]);
    }
    expect((await llamar("GET", "/repos/pendientes?repo=no-existe")).estado).toBeGreaterThanOrEqual(400);
    expect((await llamar("POST", "/repos/publicar", {})).estado).toBeGreaterThanOrEqual(400);
    expect((await llamar("GET", "/packs")).estado).toBe(200);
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

it("recibe instrucciones mientras trabaja y las procesa en orden en la misma tarea", async () => {
  const enviar = (pedido: string, tarea?: string) => llamar("POST", "/pc/tareas", {
    modo: "cambiar", repo: "esta-pc", modelo: "auto", pedido, tarea,
  });
  const inicio = await enviar("espera-inicial");
  expect(inicio.cuerpo).toMatchObject({ estado: "trabajando" });
  const { id } = inicio.cuerpo as { id: string };
  expect((await enviar("segunda instrucción", id)).estado).toBe(202);
  const tercera = await enviar("tercera instrucción", id);
  expect(tercera.cuerpo).toMatchObject({ estado: "trabajando", enCola: ["segunda instrucción", "tercera instrucción"] });
  writeFileSync(path.join(casa, "seguir"), "");
  await vi.waitFor(async () => {
    const { cuerpo } = await llamar("GET", "/tareas/" + id);
    expect(cuerpo).toMatchObject({ estado: "lista" });
    expect(cuerpo).not.toHaveProperty("enCola");
    const eventos = (cuerpo as { nuevos: { texto: string }[] }).nuevos;
    expect(eventos.map(e => e.texto).filter(m => m.startsWith("Tú: ")).slice(-2))
      .toEqual(["Tú: segunda instrucción", "Tú: tercera instrucción"]);
  }, { timeout: 5000 });
});

it("«Esta PC» también trabaja con ChatGPT: escribe donde se instala, con red, y se puede cambiar de modelo", async () => {
  for (const c of [".ssh", ".config", ".local/bin"]) mkdirSync(path.join(casa, c), { recursive: true });
  const listo = (id: string) => vi.waitFor(async () => expect((await llamar("GET", "/tareas/" + id)).cuerpo).toMatchObject({ estado: "lista" }), { timeout: 5000 });
  const datos = { modo: "cambiar", repo: "esta-pc", modelo: "chatgpt:auto", pedido: "instala algo" };
  const inicio = await llamar("POST", "/pc/tareas", datos);
  expect(inicio.estado).toBe(202);
  const { id } = inicio.cuerpo as { id: string };
  await listo(id);
  const llamada = readFileSync(path.join(casa, "codex-llamada"), "utf8");
  expect(llamada.split("\n")[0]).toBe(path.join(casa, ".local", "share", "shady", "pc"));
  expect(llamada).toContain("sandbox_workspace_write.network_access=true");
  const raices = JSON.parse(/writable_roots=(.*)/.exec(llamada)![1]!) as string[];
  expect(raices).toContain(path.join(casa, ".local/bin"));
  for (const c of ["", ".ssh", ".config", ".local", ".local/share"]) expect(raices).not.toContain(path.join(casa, c));
  expect(llamada).toContain("Pedido: instala algo");
  expect((await llamar("POST", "/pc/tareas", { ...datos, tarea: id, modelo: "auto", cambiarModelo: true, pedido: "sigue con Claude" })).estado).toBe(202);
  await listo(id);
  expect((await llamar("POST", "/pc/tareas", { ...datos, tarea: id, cambiarModelo: true, pedido: "vuelve a ChatGPT" })).estado).toBe(202);
  await listo(id);
});

it("detener cancela los mensajes pendientes sin ejecutarlos", async () => {
  rmSync(path.join(casa, "seguir"), { force: true });
  const datos = { modo: "cambiar", repo: "esta-pc", modelo: "auto", pedido: "espera-inicial" };
  const { id } = (await llamar("POST", "/pc/tareas", datos)).cuerpo as { id: string };
  const pedido = "no ejecutar";
  expect((await llamar("POST", "/pc/tareas", { ...datos, tarea: id, pedido })).estado).toBe(202);
  await llamar("POST", "/tareas/" + id + "/detener");
  await vi.waitFor(async () => {
    const { cuerpo } = await llamar("GET", "/tareas/" + id);
    expect(cuerpo).toMatchObject({ estado: "error" });
    expect(cuerpo).not.toHaveProperty("enCola");
    const eventos = (cuerpo as { nuevos: { texto: string }[] }).nuevos.map(e => e.texto);
    expect(eventos).toContain("Sin enviar: " + pedido);
    expect(eventos).not.toContain("Tú: " + pedido);
  });
});

it("continúa una integrada desde HEAD con contexto y sin modificar la sesión anterior", async () => {
  const ruta = path.join(casa, "dev", "ajustes");
  mkdirSync(ruta, { recursive: true });
  const git = (...args: string[]) => execFileSync("git", args, { cwd: ruta, encoding: "utf8" }).trim();
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Prueba");
  git("config", "user.email", "prueba@example.invalid");
  git("commit", "--allow-empty", "-m", "base");
  expect((await llamar("POST", "/repos", { ruta })).estado).toBe(200);
  git("remote", "add", "origin", "git@github.com:equipo/ajustes.git");
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  // Igual que Booka, exige que la descripción empiece con minúscula.
  git("config", "core.hooksPath", path.join(ruta, ".git", "hooks"));
  writeFileSync(path.join(ruta, ".git", "hooks", "commit-msg"), `#!/bin/sh
grep -Eq '^(Merge |chore[(]shady[)]: [a-z].{9,})' "$1"
`, { mode: 0o755 });
  const datos = { modo: "cambiar", repo: "ajustes", pedido: "Arregla pedido-anterior", permisos: "edits" };
  const original = (await llamar("POST", "/tareas", datos)).cuerpo as { id: string };
  const detalle = async (id: string) => (await llamar("GET", "/tareas/" + id)).cuerpo;
  const listo = (id: string) => vi.waitFor(async () => {
    expect(await detalle(id)).toMatchObject({ estado: "lista" });
  }, { timeout: 4000 });
  await listo(original.id);
  const ajuste = { ...datos, tarea: original.id, continuarIntegrada: true, pedido: "ajuste-siguiente" };
  expect((await llamar("POST", "/tareas", ajuste)).estado).toBe(409);
  expect((await llamar("POST", "/tareas/" + original.id + "/integrar")).estado).toBe(200);
  const integrada = await detalle(original.id);
  expect(integrada).toMatchObject({ estado: "integrada" });
  git("commit", "--allow-empty", "-m", "chore(shady): cambio posterior");
  expect((await llamar("POST", "/tareas", { ...ajuste, repo: "otro" })).estado).toBe(409);
  const nueva = (await llamar("POST", "/tareas", ajuste)).cuerpo as { id: string; rama: string };
  expect(nueva.id).not.toBe(original.id);
  await listo(nueva.id);
  expect(git("rev-parse", nueva.rama)).toBe(git("rev-parse", "HEAD"));
  expect(git("show", "HEAD:ajuste.txt")).toBe("anterior");
  expect(await detalle(original.id)).toEqual(integrada);
  expect(readFileSync(path.join(casa, "contexto"), "utf8")).toMatch(/pedido-anterior.*listo.*ajuste-siguiente/s);
  // Dos «Integrar» a la vez hacen una sola mezcla: la segunda no guarda una copia a medio borrar.
  const previo = git("rev-parse", "HEAD");
  const dobles = await Promise.all([1, 2].map(() => llamar("POST", "/tareas/" + nueva.id + "/integrar")));
  expect(dobles.map((r) => r.estado)).toEqual([200, 200]);
  expect(git("rev-parse", "HEAD^1")).toBe(previo);
  expect(git("show", "HEAD:ajuste.txt")).toBe("anterior\nnuevo");

  for (const id of [original.id, nueva.id]) {
    expect((await llamar("POST", "/tareas/" + id + "/borrar")).estado).toBe(200);
    expect((await llamar("GET", "/tareas/" + id)).estado).toBe(404);
    const archivo = readFileSync(path.join(casa, ".local/share/shady/tareas", id + ".json"), "utf8");
    expect(archivo).not.toMatch(/pedidos|eventos|pedido-anterior|ajuste-siguiente/);
  }
  const planes = async () => (await llamar("GET", "/repos/publicar?repo=ajustes")).cuerpo;
  expect(await planes()).toMatchObject([{ repo: "ajustes", trabajos: 2 }]);
  const rutaPendientes = "/repos/pendientes?repo=ajustes";
  const revisar = async () => (await llamar("GET", rutaPendientes)).cuerpo as { revision: string; diff: string };
  const revertir = (revision: string) => llamar("POST", rutaPendientes, { accion: "revertir", revision });
  const antes = await revisar();
  expect(antes.diff).toContain("+nuevo");
  expect(antes.diff).toContain("+anterior");
  writeFileSync(path.join(ruta, "otro.txt"), "conservar");
  expect((await revertir(antes.revision)).estado).toBe(409);
  git("add", "otro.txt");
  git("commit", "-m", "chore(shady): conserva otro trabajo");
  expect((await revertir(antes.revision)).estado).toBe(409);
  const confirmada = await revisar();
  expect(await revertir(confirmada.revision)).toEqual({ estado: 200, cuerpo: { ok: true } });
  expect(git("ls-files")).toBe("otro.txt");
  expect(git("show", "HEAD:otro.txt")).toBe("conservar");
  expect(await planes()).toEqual([]);
  expect((await revertir(confirmada.revision)).estado).toBe(409);
});

it("Arreglar todo comprueba la copia y relanza al agente tras solo ocho correcciones", async () => {
  const ruta = path.join(casa, "dev", "lotes");
  mkdirSync(ruta, { recursive: true });
  const git = (...args: string[]) => execFileSync("git", args, { cwd: ruta, encoding: "utf8" }).trim();
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Prueba");
  git("config", "user.email", "prueba@example.invalid");
  git("commit", "--allow-empty", "-m", "base");
  expect((await llamar("POST", "/repos", { ruta })).estado).toBe(200);
  const tarea = await llamar("POST", "/tareas", { modo: "cambiar", repo: "lotes", pedido: "Arreglar todo", arreglarMapa: true });
  const { id } = tarea.cuerpo as { id: string };
  await vi.waitFor(async () => {
    const { cuerpo } = await llamar("GET", "/tareas/" + id);
    expect(cuerpo).toMatchObject({ estado: "lista" });
    const textos = (cuerpo as { nuevos: { texto: string }[] }).nuevos.map(e => e.texto);
    expect(textos.join(" ")).toMatch(/Lote 1.*10 pendientes.*Lote 2.*0 pendientes/);
  }, { timeout: 6000 });
  expect(git("status", "--porcelain")).toBe("");
}, 10000);
