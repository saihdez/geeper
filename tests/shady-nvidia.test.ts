import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, it } from "vitest";
import { abrirPuente, type MotorCodigo } from "@/servicios/shady/puente-codigo";
import { falloNvidia, solicitarNvidia } from "@/servicios/shady/transporte-nvidia";

const final = JSON.stringify({ choices: [{ message: { content: "listo" }, finish_reason: "stop" }] });
async function probar(responder: (res: ServerResponse, n: number) => void) {
  const avisos: string[] = [];
  const vistos: Record<string, unknown>[] = [];
  const servidor = createServer((req, res) => {
    let datos = "";
    req.on("data", d => { datos += d; });
    req.on("end", () => {
      vistos.push(JSON.parse(datos));
      responder(res, vistos.length);
    });
  });
  await new Promise<void>(ok => servidor.listen(0, "127.0.0.1", ok));
  const url = "http://127.0.0.1:" + (servidor.address() as AddressInfo).port;
  const motor: MotorCodigo = {
    contexto: 10000, cuerpo: { model: "nemotron", stream: true, stream_options: { include_usage: true } },
    pedir: (datos, signal, intento) => solicitarNvidia(datos, "falsa", signal, url, intento),
    avisoNvidia: aviso => avisos.push(aviso), esperas: [1, 1], cerrar: async () => {},
  };
  const puente = await abrirPuente(motor);
  try {
    const r = await fetch(puente.url + "/responses", {
      method: "POST", headers: { authorization: "Bearer " + puente.clave }, body: JSON.stringify({ input: "hola" }),
      signal: AbortSignal.timeout(3000),
    });
    return { texto: await r.text(), avisos, vistos };
  } finally {
    await puente.cerrar();
    servidor.closeAllConnections();
    servidor.close();
  }
}

it("tras un corte reintenta sólo ese paso con el mismo modelo y contexto, sin stream_options", async () => {
  const { texto, avisos, vistos } = await probar((r, n) => n === 1 ? r.destroy() : r.end(final));
  expect(texto).toContain("response.completed");
  expect(vistos).toHaveLength(2);
  expect(vistos[1]).toEqual({ model: "nemotron", messages: vistos[0]!.messages, stream: false });
  expect(avisos[0]).toContain("respuesta completa");
  expect(avisos[0]).not.toContain("falsa");
});

it("termina al recibir DONE dividido en dos partes aunque el servidor deje abierto el socket", async () => {
  const { texto, vistos } = await probar(r => {
    r.writeHead(200, { "content-type": "text/event-stream" });
    r.write("data: " + final + "\n\ndata: [DO");
    setImmediate(() => r.write("NE]\n\n"));
  });
  expect(texto).toContain("listo");
  expect(vistos).toHaveLength(1);
});

it("descarta llamadas a herramientas cortadas incluso si el HTTP se cerró correctamente", async () => {
  const { texto, vistos } = await probar((r, n) => {
    if (n > 1) return r.end(final);
    r.end('data: {"choices":[{"delta":{"tool_calls":[{"id":"incompleta","function":{"name":"exec_command","arguments":"{"}}]}}]}\n\n');
  });
  expect(vistos).toHaveLength(2);
  expect(texto).toContain("listo");
  expect(texto).not.toContain("exec_command");
});

it("limita los intentos y no revela las cabeceras ni la respuesta de error", async () => {
  const { texto, avisos, vistos } = await probar(r => r.destroy());
  expect(vistos).toHaveLength(3);
  expect(avisos).toHaveLength(2);
  expect(texto).toContain("response.failed");
  expect(texto).not.toContain("falsa");
});

it("respeta una pausa larga de NVIDIA sin insistir de inmediato", async () => {
  const { texto, vistos } = await probar(r => r.writeHead(429, { "retry-after": "180" }).end("privado"));
  expect(vistos).toHaveLength(1);
  expect(texto).toContain("response.failed");
  expect(texto).not.toContain("privado");
});

it("distingue dónde se agotó la espera sin revelar datos de la petición", () => {
  expect(falloNvidia({ code: "CONEXION_NIM" })).toContain("tiempo de conexión");
  expect(falloNvidia({ code: "ESPERA_NIM" })).toContain("no respondió");
  expect(falloNvidia({ code: "ETIMEDOUT" })).toContain("dejó de enviar");
  expect(falloNvidia(new Error("clave privada"))).not.toContain("privada");
});

it("no vuelve a gastar tokens si NVIDIA confirmó que se alcanzó el límite de salida", async () => {
  const { texto, vistos } = await probar(r => r.end(final.replace('"stop"', '"length"')));
  expect(vistos).toHaveLength(1);
  expect(texto).toContain("límite de salida");
  expect(texto).not.toContain("listo");
});

it("si NVIDIA acepta dos conexiones sin responder, evita otros tres pedidos largos", async () => {
  const avisos: string[] = [];
  let intentos = 0;
  const puente = await abrirPuente({
    contexto: 10000, cuerpo: { stream: true }, esperas: [1, 1, 1, 1],
    avisoNvidia: s => avisos.push(s), cerrar: async () => {},
    pedir: async () => {
      intentos++;
      throw Object.assign(new Error(), { code: "ESPERA_NIM" });
    },
  });
  try {
    const r = await fetch(puente.url + "/responses", {
      method: "POST", headers: { authorization: "Bearer " + puente.clave },
      body: JSON.stringify({ input: "hola" }),
    });
    expect(await r.text()).toContain("no respondió");
    expect(intentos).toBe(2);
    expect(avisos).toHaveLength(1);
  } finally {
    await puente.cerrar();
  }
});
