/**
 * OpenGame de verdad (el CLI instalado) contra un modelo falso que pide comandos: comprueba que acepta los
 * ajustes de Geeper, que la lista cerrada de comandos rechaza lo demás, que el avance se lee y que el juego
 * se arma y revisa. No usa la tarjeta. Sólo con GEEPER_PRUEBAS_REALES=1 y OpenGame preparado.
 */
import { existsSync } from "node:fs";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pruebasReales } from "./ayudas/reales";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-juegos-agente-"));
process.env.GEEPER_DATA = dir;

interface Mensaje { role: string; content?: unknown; tool_calls?: unknown[] }
const sistemas: string[] = [];
const resultados: string[] = [];
let llamadas = 0;
let servidor: http.Server;
let base = "";

/** Lo que «pide» el modelo falso según cuántas respuestas de herramientas lleva la conversación. */
function siguiente(mensajes: Mensaje[], plantillas: string): { comando?: string; texto?: string } {
  const herramientas = mensajes.filter((m) => m.role === "tool").length;
  const pasos = ["npm install left-pad", `cp -r ${plantillas}/core/* ./`, "curl -s https://example.com", "npm run build"];
  return herramientas < pasos.length ? { comando: pasos[herramientas] } : { texto: "Listo." };
}

function sse(res: http.ServerResponse, trozos: unknown[]) {
  res.writeHead(200, { "content-type": "text/event-stream" });
  for (const t of trozos) res.write(`data: ${JSON.stringify(t)}\n\n`);
  res.end("data: [DONE]\n\n");
}

const listo = pruebasReales && existsSync(path.join(os.homedir(), "dev", "video-tools", "opengame", "dist", "cli.js"));

beforeAll(async () => {
  if (!listo) return;
  const { PLANTILLAS_JUEGO } = await import("@/servicios/juegos");
  servidor = http.createServer((req, res) => {
    let cuerpo = "";
    req.on("data", (d) => (cuerpo += d));
    req.on("end", () => {
      llamadas++;
      const j = JSON.parse(cuerpo) as { messages: Mensaje[]; stream?: boolean };
      const sis = j.messages.find((m) => m.role === "system");
      if (sis) sistemas.push(typeof sis.content === "string" ? sis.content : JSON.stringify(sis.content));
      for (const m of j.messages.filter((x) => x.role === "tool")) resultados.push(typeof m.content === "string" ? m.content : JSON.stringify(m.content));
      const s = siguiente(j.messages, PLANTILLAS_JUEGO);
      const id = `c${llamadas}`;
      const comun = { id: `r${llamadas}`, object: "chat.completion.chunk", created: 1, model: "falso" };
      if (s.comando) {
        sse(res, [
          { ...comun, choices: [{ index: 0, delta: { role: "assistant", tool_calls: [{ index: 0, id, type: "function", function: { name: "run_shell_command", arguments: "" } }] } }] },
          { ...comun, choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: JSON.stringify({ command: s.comando, description: "prueba", is_background: false }) } }] } }] },
          { ...comun, choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } },
        ]);
      } else {
        sse(res, [
          { ...comun, choices: [{ index: 0, delta: { role: "assistant", content: s.texto } }] },
          { ...comun, choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } },
        ]);
      }
    });
  });
  await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", () => ok()));
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
});
afterAll(async () => {
  if (servidor) await new Promise<void>((ok) => servidor.close(() => ok()));
});

describe.skipIf(!listo)("OpenGame real con un modelo falso", () => {
  it("usa los ajustes de Geeper, rechaza lo que no está en la lista y arma el juego", async () => {
    const j = await import("@/servicios/juegos");
    const meta = await j.crearJuego({ descripcion: "Un cuadrado que salta obstáculos para probar", motor: "rapido" });
    const etapas: string[] = [];
    const log: string[] = [];
    const r = await j.trabajarJuego(meta.id, {}, {
      log: (l) => log.push(l),
      etapa: (e) => void etapas.push(e),
      signal: new AbortController().signal,
    }, {
      motor: { base: async () => base, cerrar: async () => {} },
      dibujar: async () => Buffer.alloc(0),
      tarjeta: async () => ({ soltar: () => {} }),
    });

    // El prompt de sistema es el de OpenGame con las rutas de esta PC y las reglas de Geeper.
    expect(sistemas[0]).toMatch(/Geeper rules/);
    expect(sistemas[0]).not.toMatch(/\{TEMPLATES_DIR\}/);
    // npm install y curl no están en la lista: OpenGame los rechaza. La copia de la plantilla sí corre.
    const todo = resultados.join("\n");
    expect(todo).toMatch(/npm install left-pad[\s\S]*not (?:in|on) the allowed/i);
    expect(todo).toMatch(/curl[\s\S]*not (?:in|on) the allowed/i);
    expect(existsSync(path.join(j.dirJuego(meta.id), "codigo", "package.json"))).toBe(true);
    expect(existsSync(path.join(j.dirJuego(meta.id), "codigo", "dist", "index.html"))).toBe(true);
    expect(etapas).toContain("Preparando la base del juego");
    expect(log.some((l) => l.startsWith("[agente] run_shell_command"))).toBe(true);
    expect(["listo", "con-problemas"]).toContain(r.estado);
    // Sin telemetría: la casa propia del juego no recibió los ajustes de la persona.
    const ajustes = JSON.parse(fs.readFileSync(path.join(j.dirJuego(meta.id), "codigo", ".qwen", "settings.json"), "utf8")) as { privacy: { usageStatisticsEnabled: boolean } };
    expect(ajustes.privacy.usageStatisticsEnabled).toBe(false);
  }, 15 * 60_000);
});
