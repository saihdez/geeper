/** «Probar ahora»: Geeper con los cambios de la tarea, en otro puerto y con una copia de los datos. Una a la vez. */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, rmSync } from "node:fs";
import path from "node:path";
import { backup, DatabaseSync } from "node:sqlite";
import { correr } from "../../src/lib/proceso";
import { rutaBaseDatos } from "../../src/lib/rutas";
import { DATOS } from "./datos";
import { ErrorPedido } from "./error-pedido";

const PUERTO_PRUEBA = 3330;
let prueba: { id: string; proceso: ChildProcess; url: string } | null = null;

/** La dirección de la prueba de esta tarea, si es la que está abierta. */
export const urlPrueba = (id: string) => (prueba?.id === id ? prueba.url : undefined);

export function pararPrueba(id?: string) {
  if (!prueba || (id && prueba.id !== id)) return;
  try { process.kill(-prueba.proceso.pid!, "SIGTERM"); } catch { /* ya terminó */ }
  prueba = null;
}

export async function probar(t: { id: string; repo: string; worktree: string }): Promise<string> {
  if (t.repo !== "geeper") throw new ErrorPedido("«Probar ahora» sólo está para Geeper por ahora.");
  if (!existsSync(t.worktree)) throw new ErrorPedido("Ya no está la copia aparte de esta tarea.");
  if (prueba?.id === t.id) return prueba.url;
  pararPrueba();
  // Lo que necesita para arrancar (rápido: pnpm reusa lo ya bajado).
  const instalar = await correr("pnpm", ["install", "--frozen-lockfile", "--prefer-offline"], { cwd: t.worktree, permitirFallo: true, timeout: 600_000, signal: null });
  if (instalar.codigo !== 0) throw new ErrorPedido(`No pude preparar la prueba: ${instalar.stderr.trim().split("\n").slice(-2).join(" ").slice(0, 300)}`);
  // Una copia de tus datos: lo que hagas en la prueba no cambia tus proyectos.
  const datos = path.join(DATOS, "prueba");
  rmSync(datos, { recursive: true, force: true });
  mkdirSync(datos, { recursive: true });
  const db = path.join(datos, "geeper.db");
  if (existsSync(rutaBaseDatos())) { const origen = new DatabaseSync(rutaBaseDatos(), { readOnly: true }); try { await backup(origen, db); } finally { origen.close(); } }
  const entorno = { ...process.env, GEEPER_DATA: datos, GEEPER_DB: db, GPU_LOCK: path.join(datos, "gpu.lock"), GEEPER_ARTCRAFT_SIN_PUERTA: "1" };
  await correr("pnpm", ["exec", "prisma", "db", "push", "--skip-generate", "--accept-data-loss"], { cwd: t.worktree, env: entorno, permitirFallo: true, timeout: 120_000, signal: null });
  const proceso = spawn("pnpm", ["exec", "next", "dev", "--hostname", "127.0.0.1", "--port", String(PUERTO_PRUEBA)], {
    cwd: t.worktree, env: entorno, stdio: "ignore", detached: true,
  });
  proceso.unref();
  const url = `http://127.0.0.1:${PUERTO_PRUEBA}`;
  prueba = { id: t.id, proceso, url };
  proceso.once("exit", () => { if (prueba?.proceso === proceso) prueba = null; });
  for (let i = 0; i < 180; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    if (prueba?.proceso !== proceso) throw new ErrorPedido("La prueba se cerró al arrancar. Pídele a la IA que revise que Geeper arranque con sus cambios.");
    try {
      const r = await fetch(`${url}/api/trabajos/activos`, { signal: AbortSignal.timeout(60_000) });
      if (r.status < 500) return url;
    } catch { /* todavía arrancando */ }
  }
  pararPrueba(t.id);
  throw new ErrorPedido("La prueba tardó demasiado en arrancar.");
}
