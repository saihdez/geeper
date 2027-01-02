import { fallosEnLinea, pruebasDe } from "@/servicios/shady/evidencia";
import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Importar el módulo arrancaría el servidor. Evaluamos sólo el controlador con un hijo ficticio.
const archivo = "scripts/shady/servidor.ts";
const fuente = ts.createSourceFile(archivo, readFileSync(archivo, "utf8"), ts.ScriptTarget.Latest);
const controlador = fuente.statements.find(s => ts.isFunctionDeclaration(s) && s.name?.text === "correrAgente")!;
const codigo = ts.transpile(controlador.getText(fuente), { target: ts.ScriptTarget.ES2023 });

function iniciar(otra: string | { cuenta: string; modelo: string; nombre: string } | null = null, nueva = true, cambios: { tarea?: object; mundo?: object } = {}) {
  const tarea = {
    id: "ejemplo", modelo: "sonnet", estado: "trabajando", cuenta: "a", hilo: "anterior", pedidos: ["pedido"],
    eventos: [] as { tipo: string; texto: string }[], duraciones: [] as number[], ...cambios.tarea,
  };
  const hijo = Object.assign(new EventEmitter(), {
    stdin: Object.assign(new EventEmitter(), { end: vi.fn() }), stdout: new EventEmitter(), stderr: new EventEmitter(),
  });
  const procesos = new Map();
  const vuelta = vi.fn();
  runInNewContext(codigo + '\ncorrerAgente(tarea, "pedido", nueva, []);', {
    fallosEnLinea, pruebasDe, proponerAprendido: vi.fn(), ultimoTexto: () => "Listo", tarea, nueva, procesos, vuelta, MUESTRAS: 10, ladoDe: () => "claude", skillDelMensaje: vi.fn(), guiaDelPedido: vi.fn(),
    programaClaude: vi.fn(), argsClaude: vi.fn(), entornoClaude: vi.fn(), entornoDeCuenta: vi.fn(),
    comoAbrir: () => ({}), prepararPack: vi.fn(), archivoMcp: vi.fn(), spawn: () => hijo,
    guardar: vi.fn(), consumoHilo: vi.fn(), probadasPorTarea: new Map(), rendimiento: {}, registrar: vi.fn(),
    guardarRendimiento: vi.fn(), esSinUso: (s: string) => s.includes("agotada"), SIN_SESION: /caducada/,
    SIN_CONVERSACION: /inexistente/, otraCuentaConSesion: async () => typeof otra === "string" ? { cuenta: otra } : otra, randomUUID: () => "sesion",
    pedidoParaOtraCuenta: () => "continuar",
    // Sin cambios que integrar: al terminar no pregunta en el teléfono.
    diff: async () => "", avisarTelefono: vi.fn(), preguntarTelefono: vi.fn(), ...cambios.mundo,
  });
  async function cerrar(estado: number, mensaje = "") {
    hijo.stderr.emit("data", Buffer.from(mensaje));
    for (const fn of hijo.rawListeners("close")) await fn.call(hijo, estado);
    expect(procesos.size).toBe(0);
  }
  return { tarea, cerrar, vuelta };
}

it("registra la duración de una vuelta exitosa", async () => {
  const { tarea, cerrar } = iniciar();
  await cerrar(0);
  expect(tarea.estado).toBe("lista");
  expect(tarea.duraciones).toHaveLength(1);
});

it("propone lo aprendido sólo si la vuelta salió bien y no es de la PC", async () => {
  for (const [estado, pc, veces] of [[0, false, 1], [1, false, 0], [0, true, 0]] as const) {
    const proponerAprendido = vi.fn();
    await iniciar(null, true, { tarea: { repo: "geeper", pc }, mundo: { proponerAprendido, instruccionesPc: () => "" } }).cerrar(estado);
    expect(proponerAprendido.mock.calls).toEqual(veces ? [["geeper", "Listo"]] : []);
  }
});

it("conserva el error y avisa si se agotan las cuentas", async () => {
  const { tarea, cerrar, vuelta } = iniciar();
  await cerrar(1, "agotada");
  expect(tarea.estado).toBe("error");
  expect(tarea.eventos.map(e => e.tipo)).toEqual(["error", "aviso"]);
  expect(tarea.duraciones).toHaveLength(0);
  expect(vuelta).not.toHaveBeenCalled();
});

it.each(["agotada", "caducada"])("retoma con otra cuenta si está %s", async mensaje => {
  const { tarea, cerrar, vuelta } = iniciar("b");
  await cerrar(1, mensaje);
  expect(tarea.cuenta).toBe("b");
  expect(tarea.hilo).toBeUndefined();
  expect(vuelta).toHaveBeenCalledWith(tarea, "continuar", true, [], false, true, expect.anything());
});

it.each([true, false])("sólo recupera un hilo inexistente al reanudar (nueva=%s)", async nueva => {
  const { cerrar, vuelta } = iniciar(null, nueva);
  await cerrar(1, "inexistente");
  expect(vuelta).toHaveBeenCalledTimes(nueva ? 0 : 1);
});

/** El arranque con cada programa: qué recibe el agente por su entrada y qué queda si no abre. */
function arrancar(cambios: { tarea?: object; mundo?: object; nueva?: boolean; imagenes?: unknown[]; puente?: object } = {}) {
  const tarea = { id: "ejemplo", modelo: "sonnet", estado: "trabajando", rama: "shady/x", eventos: [] as object[], ...cambios.tarea } as Record<string, unknown>;
  const end = vi.fn();
  const hijo = Object.assign(new EventEmitter(), { stdin: Object.assign(new EventEmitter(), { end }), stdout: new EventEmitter(), stderr: new EventEmitter() });
  const mundo = {
    spawn: vi.fn(() => hijo), mkdirSync: vi.fn(), rmSync: vi.fn(), mkdtempSync: () => "/tmp/shady-x", path: { join: (...p: string[]) => p.join("/"), dirname: () => "/bin", delimiter: ":" },
    os: { tmpdir: () => "/tmp" }, process: { env: {} }, console, tarea, nueva: cambios.nueva ?? true, imagenes: cambios.imagenes ?? [], puente: cambios.puente,
    procesos: new Map(), puentes: new Set(), ladoDe: (m: string) => (m.startsWith("chatgpt") ? "chatgpt" : "claude"), rutaCodex: () => "/bin/codex",
    skillDelMensaje: () => ({ nombre: "tdd" }), guiaDelPedido: () => "", programaClaude: vi.fn(), argsClaude: vi.fn(), entornoClaude: () => ({}), entornoDeCuenta: () => ({}),
    comoAbrir: (cmd: string, args: string[], env: object) => ({ cmd, args, env }), prepararPack: vi.fn(() => null as object | null), archivoMcp: vi.fn(), guardar: vi.fn(),
    argsCodex: vi.fn(), argsPuente: vi.fn(), argModeloCodex: () => [], contextoCodex: () => [], sinHerramientasCodex: vi.fn(), carpetasPc: () => ["/docs"], instruccionesPc: () => "EN PC",
    instruccionesCodex: (r: string) => `EN ${r}`, reglasDe: async () => " + REGLAS", pedidoCodexConSkill: (p: string, a: string | null) => `${p} [${a}]`, leerSkill: () => ({ archivo: "SKILL.md" }),
    entradaClaude: (p: string) => `imagenes+${p}`, TRABAJO_PC: "/pc", CASA_LIBRE: "/libre", TERMINAL: "terminal", ...cambios.mundo,
  };
  const correr = () => runInNewContext(codigo + '\ncorrerAgente(tarea, "pedido", nueva, imagenes, puente);', mundo);
  return { tarea, end, mundo, correr };
}

it.each([
  ["Claude", {}, ""],
  ["Claude con imágenes", { imagenes: ["x"] }, "imagenes+pedido"],
  ["Claude con guía e imágenes", { imagenes: ["x"], mundo: { guiaDelPedido: () => "guía" } }, "imagenes+pedido\n\nguía"],
  ["Codex, conversación nueva", { tarea: { modelo: "chatgpt:x", hilo: "h" } }, "EN shady/x + REGLAS\n\nPedido: pedido [SKILL.md]"],
  ["Codex, sigue el hilo", { tarea: { modelo: "chatgpt:x", hilo: "h" }, nueva: false }, "pedido [SKILL.md]"],
  ["Codex sin hilo", { tarea: { modelo: "chatgpt:x" }, nueva: false }, "EN shady/x + REGLAS\n\nPedido: pedido [SKILL.md]"],
  ["Codex en la PC", { tarea: { modelo: "chatgpt:x", pc: true } }, "EN PC\n\nPedido: pedido [SKILL.md]"],
  ["Codex con pack", { tarea: { modelo: "chatgpt:x", hilo: "h" }, nueva: false, mundo: { prepararPack: () => ({ pedido: "del pack" }) } }, "del pack"],
])("entrega el pedido: %s", async (_, cambios, entrada) => {
  const { end, correr, mundo } = arrancar(cambios);
  correr();
  await Promise.resolve();
  expect(end).toHaveBeenCalledExactlyOnceWith(entrada);
  expect(mundo.procesos.size).toBe(1);
});

it("suma el antecedente sólo al empezar una conversación", () => {
  const con = (nueva: boolean) => {
    const { end, correr } = arrancar({ tarea: { antecedente: "ANTES" }, imagenes: ["x"], nueva });
    correr();
    return end.mock.calls[0]![0] as string;
  };
  expect(con(true)).toMatch(/^imagenes\+Contexto histórico[^]*ANTES\n\nAjuste nuevo:\npedido$/);
  expect(con(false)).toBe("imagenes+pedido");
});

it("crea las carpetas del puente y de la PC antes de abrir Codex", () => {
  const { correr, mundo } = arrancar({ tarea: { modelo: "chatgpt:x", pc: true }, puente: { clave: "k", cerrar: async () => {} } });
  correr();
  expect(mundo.mkdirSync.mock.calls.map((c: unknown[]) => c[0])).toEqual(["/libre", "/pc"]);
});

it("si no abre, limpia las imágenes, deja la tarea en error y avisa", () => {
  const { tarea, correr, mundo } = arrancar({ tarea: { modelo: "chatgpt:x" }, imagenes: ["x"], mundo: { spawn: () => { throw new Error("no abre"); } } });
  expect(correr).toThrow("no abre");
  expect(tarea.estado).toBe("error");
  expect(mundo.rmSync).toHaveBeenCalledOnce();
  expect(mundo.procesos.size).toBe(0);
});

it("sin Codex instalado lo dice y no abre nada", () => {
  const { tarea, correr, mundo } = arrancar({ tarea: { modelo: "chatgpt:x" }, mundo: { rutaCodex: () => null } });
  correr();
  expect(tarea.eventos).toEqual([{ tipo: "error", texto: "No encontré Codex en esta computadora." }]);
  expect(mundo.spawn).not.toHaveBeenCalled();
});

it("cambia de proveedor sin perder la tarea ni reutilizar el hilo", async () => {
  const { tarea, cerrar, vuelta } = iniciar({ cuenta: "terminal", modelo: "chatgpt:gpt-6.3-astra", nombre: "Astra" });
  await cerrar(1, "agotada");
  expect(tarea).toMatchObject({ modelo: "chatgpt:gpt-6.3-astra", cuenta: "terminal", estado: "trabajando" });
  expect(tarea.hilo).toBeUndefined();
  expect(vuelta).toHaveBeenCalledOnce();
});

/** Una tarea que termina con cambios y lo que contesta la persona en el teléfono. */
function preguntar(responder: (signal: AbortSignal) => unknown = () => true, cambios: { tarea?: object; diff?: string } = {}) {
  const tareas = new Map<string, unknown>();
  const integrar = vi.fn(async () => "Integrado");
  const avisarTelefono = vi.fn();
  const preguntarTelefono = vi.fn(async (_pregunta: string, op: { signal: AbortSignal }) => responder(op.signal));
  const r = iniciar(null, true, {
    tarea: { repo: "geeper", ...cambios.tarea },
    mundo: {
      tareas, integrar, avisarTelefono, preguntarTelefono, diff: async () => cambios.diff ?? "+ algo", ultimoTexto: () => "Cambié el botón",
      esDePr: () => false, instruccionesPc: () => "", AbortController, setInterval, clearInterval,
    },
  });
  tareas.set("ejemplo", r.tarea);
  return { ...r, tareas, integrar, avisarTelefono, preguntarTelefono };
}
/** Deja correr lo que quedó en marcha después de cerrar. */
const reposar = () => vi.advanceTimersByTimeAsync(0);

describe("«¿Lo integro?» en el teléfono", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("con «sí» integra una vez y deja de vigilar", async () => {
    const { tarea, cerrar, integrar, preguntarTelefono } = preguntar();
    await cerrar(0);
    await reposar();
    expect(preguntarTelefono).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/geeper: pedido\n\nCambié el botón[^]*¿Lo integro\?$/), expect.objectContaining({ si: "Sí, intégralo", no: "Lo reviso en la PC" }));
    expect(integrar).toHaveBeenCalledExactlyOnceWith(tarea);
    expect(tarea.eventos).toContainEqual({ tipo: "aviso", texto: "Integrado" });
    expect(preguntarTelefono.mock.calls[0]![0]).not.toContain("Sin comprobar");
    // Ese «sí» vale por esta vez: la próxima vuelta vuelve a preguntar.
    expect(tarea).toHaveProperty("integrarAlTerminar", false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([["«no»", false], ["sin respuesta", null]])("con %s no integra ni ahora ni en la próxima vuelta", async (_, respuesta) => {
    const { tarea, cerrar, integrar, preguntarTelefono } = preguntar(() => respuesta);
    await cerrar(0);
    await reposar();
    expect(preguntarTelefono).toHaveBeenCalledOnce();
    expect(integrar).not.toHaveBeenCalled();
    expect(tarea).not.toHaveProperty("integrarAlTerminar", true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each<[string, (p: ReturnType<typeof preguntar>) => void]>([
    ["le pidieron otro ajuste", (p) => { p.tarea.pedidos.push("otro"); }],
    ["volvió a trabajar", (p) => { p.tarea.estado = "trabajando"; }],
    ["la borraron", (p) => { p.tareas.clear(); }],
  ])("un «sí» que llega cuando %s no integra, y la pregunta se retira", async (_, cambiar) => {
    let contestar!: (si: boolean) => void;
    let signal!: AbortSignal;
    const p = preguntar((s) => { signal = s; return new Promise((ok) => { contestar = ok; }); });
    await p.cerrar(0);
    await vi.advanceTimersByTimeAsync(3000);
    expect(signal.aborted).toBe(false);
    cambiar(p);
    await vi.advanceTimersByTimeAsync(3000);
    expect(signal.aborted).toBe(true);
    contestar(true);
    await reposar();
    expect(p.integrar).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("dice cuántas cosas quedaron sin comprobar", async () => {
    const { tarea, cerrar, preguntarTelefono } = preguntar(() => false);
    Object.defineProperty(tarea, "pruebas", { get: () => [{ estado: "comprobado" }, { estado: "sin-comprobar" }, { estado: "sin-comprobar" }], set: () => {} });
    await cerrar(0);
    await reposar();
    expect(preguntarTelefono.mock.calls[0]![0]).toContain("Sin comprobar: 2.");
  });

  it.each([
    ["no cambió nada", { diff: " \n" }],
    ["trabajó en la PC", { tarea: { pc: true } }],
    ["es de un PR", { tarea: { pr: 7 } }],
    ["sólo planificó", { tarea: { permisos: "plan" } }],
  ])("no pregunta si %s", async (_, cambios) => {
    const { cerrar, integrar, preguntarTelefono } = preguntar(undefined, cambios);
    await cerrar(0);
    await reposar();
    expect(preguntarTelefono).not.toHaveBeenCalled();
    expect(integrar).not.toHaveBeenCalled();
  });

  it("si la tarea falló, avisa y no ofrece integrar", async () => {
    const { cerrar, integrar, avisarTelefono, preguntarTelefono } = preguntar();
    await cerrar(1, "se rompió");
    await reposar();
    expect(avisarTelefono).toHaveBeenCalledExactlyOnceWith("ShadyAI no pudo terminar: pedido", "error");
    expect(preguntarTelefono).not.toHaveBeenCalled();
    expect(integrar).not.toHaveBeenCalled();
  });
});

describe("lo que sigue al terminar una vuelta", () => {
  /** Los tres pasos anotan si los llamaron y en qué estado se guardó la tarea. */
  function conPaso(tarea: object) {
    const guardados: string[] = [];
    const pasos = { avanzarMapa: vi.fn(async () => true), continuarTarea: vi.fn(async () => {}), alTerminar: vi.fn() };
    const { avanzarMapa, continuarTarea, alTerminar } = pasos;
    const r = iniciar(null, true, { tarea, mundo: {
      avanzarMapa, continuarTarea, prs: { alTerminar }, esDePr: () => true, ultimoTexto: () => "Listo", tareas: new Map(),
      guardar: (t: { estado: string }) => { guardados.push(t.estado); },
    } });
    return { ...r, pasos, guardados };
  }
  const casos = [
    ["el próximo lote del arreglo", "avanzarMapa", { arreglo: {} }, [false]],
    ["el mensaje en cola", "continuarTarea", { cola: [{ pedido: "otro" }] }, [{ pedido: "otro" }, true]],
    ["el cierre del PR", "alTerminar", { pr: { numero: 7 } }, ["Listo"]],
  ] as const;

  it.each(casos)("si salió bien, sigue con %s sin mostrarla como lista", async (_, paso, extra, datos) => {
    const { tarea, cerrar, pasos, guardados } = conPaso(extra);
    await cerrar(0);
    for (const [nombre, fn] of Object.entries(pasos)) expect(fn).toHaveBeenCalledTimes(nombre === paso ? 1 : 0);
    expect(pasos[paso]).toHaveBeenCalledWith(tarea, ...datos);
    expect(guardados).not.toContain("lista");
  });

  it.each(casos)("si falló, no sigue con %s y queda en error", async (_, _paso, extra) => {
    const { tarea, cerrar, pasos, guardados } = conPaso(extra);
    await cerrar(1, "se rompió");
    for (const fn of Object.values(pasos)) expect(fn).not.toHaveBeenCalled();
    expect(tarea.estado).toBe("error");
    expect(guardados.at(-1)).toBe("error");
  });
});
