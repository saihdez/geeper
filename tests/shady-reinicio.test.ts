/** Recuperación de ShadyAI en un HOME temporal. El ejecutable sólo anota la invocación. */
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, it, vi } from "vitest";

it.skipIf(process.platform === "win32")("tras el corte reanuda una vez y no repite tareas canceladas o terminadas al reiniciar", async () => {
  const casa = mkdtempSync(path.join(tmpdir(), "geeper-shady-recuperacion-"));
  const tareas = path.join(casa, ".local", "share", "shady", "tareas");
  const config = path.join(casa, ".config", "geeper");
  const agente = path.join(casa, "agente-local");
  const archivo = (id: string) => path.join(tareas, id + ".json");
  const ejecuciones = () => readFileSync(path.join(casa, "contador"), "utf8").trim().split("\n");
  const estado = (id: string) => JSON.parse(readFileSync(archivo(id), "utf8")).estado;
  mkdirSync(tareas, { recursive: true });
  mkdirSync(config, { recursive: true });
  writeFileSync(path.join(config, "shady.token"), "t".repeat(64), { mode: 0o600 });
  writeFileSync(agente, `#!/bin/sh
echo reanudada >> "$HOME/contador"
echo '{"type":"result","subtype":"success","result":"listo"}'
`, { mode: 0o755 });
  for (const [id, inicial] of [["cortada", "trabajando"], ["final", "lista"], ["detenida", "error"], ["ausente", "trabajando"]] as const) {
    writeFileSync(archivo(id), JSON.stringify({
      id, repo: "esta-pc", rama: "", base: "", ramaBase: "", pc: true,
      worktree: id === "ausente" ? path.join(casa, "sin-copia") : casa,
      sesion: id, modelo: "claude:sonnet", pedidos: ["tarea de prueba"], estado: inicial, eventos: [], creada: new Date().toISOString(),
    }));
  }
  try {
    for (let vuelta = 0; vuelta < 2; vuelta++) {
      const s = createServer();
      s.listen(0, "127.0.0.1");
      await once(s, "listening");
      const dir = s.address();
      if (!dir || typeof dir === "string") throw new Error("Falta el puerto de prueba");
      s.close();
      await once(s, "close");
      const servicio = spawn(process.execPath, ["--import", "tsx", "scripts/shady/servidor.ts"], {
        env: { NODE_ENV: "test", HOME: casa, PATH: "/usr/bin:/bin", GEEPER_CLAUDE: agente, GEEPER_CONFIG: config, SHADY_PUERTO: String(dir.port), GEEPER_ESCRITORIO: "1" },
        stdio: ["ignore", "pipe", "pipe"],
      });
      let registro = "";
      servicio.stdout.on("data", (texto) => { registro += String(texto); });
      servicio.stderr.on("data", (texto) => { registro += String(texto); });
      try {
        await vi.waitFor(() => {
          expect(registro).toContain("escuchando");
          expect(estado("cortada")).toBe("lista");
          expect(estado("ausente")).toBe("error");
          expect(estado("detenida")).toBe("error");
          expect(estado("final")).toBe("lista");
          expect(ejecuciones()).toEqual(["reanudada"]);
        }, { timeout: 12_000 });
      } finally {
        if (servicio.exitCode === null && servicio.signalCode === null) {
          const salida = once(servicio, "exit");
          servicio.kill("SIGTERM");
          await salida;
        }
      }
    }
  } finally {
    rmSync(casa, { recursive: true, force: true });
  }
}, 40_000);
