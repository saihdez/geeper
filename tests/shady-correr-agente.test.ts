import { EventEmitter } from "node:events";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { expect, it, vi } from "vitest";

// Importar el módulo arrancaría el servidor. Evaluamos sólo el controlador con un hijo ficticio.
const archivo = "scripts/shady/servidor.ts";
const fuente = ts.createSourceFile(archivo, readFileSync(archivo, "utf8"), ts.ScriptTarget.Latest);
const controlador = fuente.statements.find(s => ts.isFunctionDeclaration(s) && s.name?.text === "correrAgente")!;
const codigo = ts.transpile(controlador.getText(fuente), { target: ts.ScriptTarget.ES2023 });

function iniciar(otra: string | null = null, nueva = true) {
  const tarea = {
    id: "ejemplo", modelo: "sonnet", estado: "trabajando", cuenta: "a", hilo: "anterior",
    eventos: [] as { tipo: string; texto: string }[], duraciones: [] as number[],
  };
  const hijo = Object.assign(new EventEmitter(), {
    stdin: Object.assign(new EventEmitter(), { end: vi.fn() }), stdout: new EventEmitter(), stderr: new EventEmitter(),
  });
  const procesos = new Map();
  const vuelta = vi.fn();
  runInNewContext(codigo + '\ncorrerAgente(tarea, "pedido", nueva, []);', {
    tarea, nueva, procesos, vuelta, MUESTRAS: 10, ladoDe: () => "claude", skillDelMensaje: vi.fn(), guiaDelPedido: vi.fn(),
    programaClaude: vi.fn(), argsClaude: vi.fn(), entornoClaude: vi.fn(), entornoDeCuenta: vi.fn(),
    comoAbrir: () => ({}), prepararPack: vi.fn(), archivoMcp: vi.fn(), spawn: () => hijo,
    guardar: vi.fn(), consumoHilo: vi.fn(), probadasPorTarea: new Map(), rendimiento: {}, registrar: vi.fn(),
    guardarRendimiento: vi.fn(), esSinUso: (s: string) => s.includes("agotada"), SIN_SESION: /caducada/,
    SIN_CONVERSACION: /inexistente/, otraCuentaConSesion: async () => otra, randomUUID: () => "sesion",
    pedidoParaOtraCuenta: () => "continuar",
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
  expect(vuelta).toHaveBeenCalledWith(tarea, "continuar", true, [], false, true);
});

it.each([true, false])("sólo recupera un hilo inexistente al reanudar (nueva=%s)", async nueva => {
  const { cerrar, vuelta } = iniciar(null, nueva);
  await cerrar(1, "inexistente");
  expect(vuelta).toHaveBeenCalledTimes(nueva ? 0 : 1);
});
