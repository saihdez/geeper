/**
 * ShadyAI → Lo aprendido, en el servicio de Linux: lee y cambia las reglas con `~/.local/bin/aprende`.
 * Rutas: GET /aprendido, POST /aprendido (una escrita por la persona), POST /aprendido/<id>/(si|no|sigue|editar).
 */
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { correr } from "../../src/lib/proceso";
import { aprendidoEn, Leccion, PedidoLeccion, PedidoRegla, type EstadoAprendido } from "../../src/servicios/shady/aprendido";

const CLI = () => process.env.APRENDE_CLI ?? path.join(os.homedir(), ".local", "bin", "aprende");

async function aprende(...args: string[]): Promise<string> {
  const r = await correr(CLI(), args, { cwd: os.homedir(), timeout: 15_000, signal: null, permitirFallo: true });
  if (r.codigo !== 0) throw new Error(r.stderr.trim().split("\n").at(-1) || "No se pudo guardar.");
  return r.stdout.trim();
}

async function estado(repos: string[]): Promise<EstadoAprendido> {
  if (!existsSync(CLI())) return { instalado: false, lecciones: [], repos };
  return { instalado: true, lecciones: z.array(Leccion).parse(JSON.parse(await aprende("lista", "--todas", "--json"))), repos };
}

/** Cuántas esperan el «sí»; 0 si no se pueden leer: es sólo el número del menú. */
export const porConfirmar = () => estado([]).then((e) => e.lecciones.filter((l) => l.estado === "propuesta").length, () => 0);

/** Las reglas del repo para un agente sin los ganchos de Claude Code (Codex y los modelos de esta PC). */
export async function reglasDe(repo: string): Promise<string> {
  if (!existsSync(CLI())) return "";
  try {
    const reglas = await aprende("contexto", `--repo=${repo}`);
    return reglas && `\n\nReglas que la persona ya confirmó para este repo:\n${reglas}`;
  } catch (e) {
    console.warn("[shady] No pude leer lo aprendido", e);
    return "";
  }
}

/** Lo que propone un agente al cerrar su respuesta queda esperando el «sí» de la persona. */
export async function proponerAprendido(repo: string, respuesta: string): Promise<void> {
  if (!existsSync(CLI())) return;
  for (const regla of aprendidoEn(respuesta)) {
    await aprende("anotar", `--repo=${repo}`, "--", regla).catch((e: unknown) => console.warn("[shady] No pude anotar lo aprendido", e));
  }
}

/** Atiende /aprendido…; devuelve null si la ruta no es de aquí. */
export async function atenderAprendido(metodo: string, partes: string[], repos: string[], leerCuerpo: () => Promise<unknown>): Promise<[number, unknown] | null> {
  if (partes[0] !== "aprendido") return null;
  if (metodo === "GET" && partes.length === 1) return [200, await estado(repos)];
  if (metodo !== "POST") return [404, { error: "No existe." }];
  if (!existsSync(CLI())) return [409, { error: "En este equipo no está el comando «aprende»." }];
  const [, id, accion] = partes;
  let orden: string[];
  if (partes.length === 1) {
    const { regla, repo } = PedidoLeccion.parse(await leerCuerpo());
    orden = ["anotar", "--persona", ...(repo === "*" ? ["--global"] : [`--repo=${repo}`]), "--", regla];
  } else if (partes.length === 3 && /^[a-f0-9]{8}$/.test(id!) && accion === "editar") {
    orden = ["editar", id!, "--", PedidoRegla.parse(await leerCuerpo()).regla];
  } else if (partes.length === 3 && /^[a-f0-9]{8}$/.test(id!) && ["si", "no", "sigue"].includes(accion!)) {
    orden = [accion!, id!];
  } else return [404, { error: "No existe." }];
  try { await aprende(...orden); } catch (e) { return [409, { error: e instanceof Error ? e.message : "No se pudo guardar." }]; }
  return [200, await estado(repos)];
}
