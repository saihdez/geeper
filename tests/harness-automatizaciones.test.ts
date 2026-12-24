import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { configurarHarness, opcionesHarness } from "@/servicios/harness-config";
import { conHarness, harnessDisponible } from "@/servicios/deepseek-harness";
import { crearMotor } from "@/servicios/shady/programadas-motor";
import { prepararProgramada } from "../scripts/shady/programadas";
import { cambiarPacks } from "@/servicios/shady/packs-disco";
import { contextoLocal } from "@/servicios/shady/harness-contexto";
import { conDiagnostico } from "@/servicios/shady/harness-apoyo";
import { puenteHarness } from "@/lib/harness-puente";
import { POST } from "@/app/api/shady/[...ruta]/route";

let casa: string;
const real = harnessDisponible() && process.env.GEEPER_PROBAR_DSH === "1";
beforeEach(() => {
  casa = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-automatizaciones-"));
  vi.stubEnv("GEEPER_CONFIG", casa);
  if (!real) vi.stubEnv("GEEPER_DSH_PYTHON", process.execPath);
});
afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(casa, { recursive: true, force: true });
});

it("sólo permite cambiar la configuración en esta PC y valida todas las opciones", async () => {
  const req = new Request("http://otra/api/shady/harness", { method: "POST", headers: { host: "otra" } });
  expect((await POST(req, { params: Promise.resolve({ ruta: ["harness"] }) })).status).toBe(400);
  const opciones = { ...opcionesHarness(), reparar: false, analisis: false };
  configurarHarness(opciones);
  expect(() => configurarHarness({ ...opciones, terminal: true })).toThrow();
  expect(opcionesHarness()).toEqual(opciones);
  const llamada = vi.fn(async () => "dato");
  await conHarness("x".repeat(3000) + " analiza", { json: false }, AbortSignal.timeout(2000), 8192, llamada);
  expect(llamada).toHaveBeenCalledTimes(1);
  expect(llamada.mock.calls[0]).toContain("x".repeat(3000) + " analiza");
});

it("añade sólo nombres MCP y respeta las skills manuales y explícitas", () => {
  fs.writeFileSync(path.join(casa, ".claude.json"), JSON.stringify({ mcpServers: { ejemplo: { command: "secreto" } } }));
  const nombres = contextoLocal("¿Qué conectores tengo?", casa);
  expect(nombres).toContain("ejemplo");
  expect(nombres).not.toContain("secreto");
  expect(contextoLocal("Haz un plan de lanzamiento", casa)).toBe("");
  const ruta = path.join(casa, ".agents/skills/founder-launch");
  fs.mkdirSync(ruta, { recursive: true });
  const skill = (manual: boolean) => fs.writeFileSync(path.join(ruta, "SKILL.md"), `---\nname: founder-launch\ndisable-model-invocation: ${manual}\n---\nGuía local`);
  skill(false);
  cambiarPacks({ accion: "instalar", ids: ["founder-launch"] }, casa);
  expect(contextoLocal("Haz un plan de lanzamiento", casa)).toContain("Guía local");
  expect(contextoLocal("/tdd plan de lanzamiento", casa)).toBe("");
  skill(true);
  expect(contextoLocal("Haz un plan de lanzamiento", casa)).toBe("");
});

it("conserva la barra y aísla el resultado anterior por tarea, instrucciones y modelo local", async () => {
  const entradas: string[] = [];
  const motor = crearMotor({
    archivo: path.join(casa, "tareas.json"), preparar: prepararProgramada,
    charlar: async (motor, pedido) => { entradas.push(pedido); return { texto: "resultado previo", motor }; },
    guardarCharla: () => "id",
  });
  const base = { titulo: "Informe", pedido: "/tdd Compara con el anterior", modelo: "local", cuando: { tipo: "diaria", hora: "08:00" } };
  const { id } = motor.crear(base);
  await motor.probar(id);
  await motor.probar(id);
  await motor.probar(motor.crear(base).id);
  motor.editar(id, { pedido: "Resume el anterior" });
  await motor.probar(id);
  motor.editar(id, { modelo: "auto" });
  await motor.probar(id);
  await motor.probar(id);
  expect(entradas[0]).toMatch(/^\/tdd /);
  expect(entradas.map(x => x.includes("resultado previo"))).toEqual([false, true, false, false, false, false]);
});

it.skipIf(!real)("rechaza solicitudes sin clave o con herramientas", async () => {
  const modelo = vi.fn(async () => "nunca");
  const puente = await puenteHarness(modelo, AbortSignal.timeout(4000), 1);
  try {
    const url = `http://127.0.0.1:${puente.puerto}/v1/messages`;
    expect((await fetch(url, { method: "POST" })).status).toBe(403);
    expect((await fetch(url, { method: "POST", headers: { "x-api-key": puente.clave }, body: JSON.stringify({ tools: [{}], messages: [{ role: "user", content: "Hola" }] }) })).status).toBe(400);
    expect(modelo).not.toHaveBeenCalled();
  } finally { await puente.cerrar(); }
});

it.skipIf(!real)("diagnostica dos fallos una sola vez y deja las herramientas al agente", async () => {
  const envios: unknown[] = [];
  const motor = conDiagnostico({
    contexto: 8192, cuerpo: { model: "prueba" },
    pedir: async c => { envios.push(c); return { estado: 200, texto: JSON.stringify({ choices: [{ message: { content: "hipótesis" } }] }) }; },
    cerrar: async () => {},
  }, () => {});
  const fallo = { role: "tool", content: "Process exited with code 1" };
  const signal = AbortSignal.timeout(20000);
  await motor.pedir({ messages: [fallo] }, signal);
  const paso = { messages: [fallo, fallo], tools: [{ name: "shell" }] };
  await motor.pedir(paso, signal);
  await motor.pedir(paso, signal);
  expect(envios).toHaveLength(4);
  expect(envios[1]).not.toHaveProperty("tools");
  expect(JSON.stringify(envios[2])).toContain("hipótesis");
  expect(envios[3]).toEqual(paso);
}, 25000);
