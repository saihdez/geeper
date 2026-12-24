import { createReadStream } from "node:fs";
import { readdir } from "node:fs/promises";
import { createInterface } from "node:readline";
import path from "node:path";
import { sumarTokens, tokensDeUso, type Tokens } from "../../src/servicios/shady/tokens";

/** El UUIDv7 de Codex da el día del hilo. Busca sólo su archivo, incluso si cambió la zona horaria. */
export async function recuperarTokensCodex(casa: string, hilo: string, carpeta: string): Promise<Tokens | undefined> {
  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-7[a-f0-9]{3}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(hilo)) return;
  const inicio = parseInt(hilo.replaceAll("-", "").slice(0, 12), 16);
  for (const dia of [0, -1, 1]) {
    const fecha = new Date(inicio + dia * 86400000).toISOString().slice(0, 10);
    const dir = path.join(casa, "sessions", ...fecha.split("-"));
    const archivos = await readdir(dir, { withFileTypes: true }).catch(() => []);
    const archivo = archivos.find((f) => f.isFile() && f.name.startsWith("rollout-") && f.name.endsWith(`-${hilo}.jsonl`));
    if (!archivo) continue;
    const flujo = createReadStream(path.join(dir, archivo.name), { encoding: "utf8" });
    let verificado = false;
    let ultimo: Tokens | undefined;
    try {
      for await (const linea of createInterface({ input: flujo, crlfDelay: Infinity })) {
        if (!verificado) {
          const meta = JSON.parse(linea);
          if (meta?.type !== "session_meta" || meta.payload?.id !== hilo || meta.payload.cwd !== carpeta) return;
          verificado = true;
        } else if (linea.includes('"token_count"')) {
          // Cada muestra ya acumula todo el hilo. Nunca se suman las muestras entre sí.
          const e = JSON.parse(linea);
          if (e?.type !== "event_msg" || e.payload?.type !== "token_count") continue;
          ultimo = tokensDeUso(e.payload.info?.total_token_usage) ?? ultimo;
        }
      }
    } catch { /* Puede haberse interrumpido la última escritura. */ }
    finally { flujo.destroy(); }
    return ultimo;
  }
}

/** Claude registra un mismo mensaje en varias líneas (texto y herramientas). Cuenta cada id una vez. */
export async function recuperarTokensClaude(casa: string, sesion: string, carpeta: string): Promise<Tokens | undefined> {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(sesion)) return;
  const proyecto = carpeta.replace(/[^a-zA-Z0-9]/g, "-");
  const archivo = path.join(casa, "projects", proyecto, `${sesion}.jsonl`);
  const flujo = createReadStream(archivo, { encoding: "utf8" });
  const mensajes = new Map<string, Tokens>();
  try {
    for await (const linea of createInterface({ input: flujo, crlfDelay: Infinity })) {
      if (!linea.includes('"usage"')) continue;
      const e = JSON.parse(linea);
      if (e?.type !== "assistant" || e.sessionId !== sesion || e.cwd !== carpeta || typeof e.message?.id !== "string") continue;
      const tokens = tokensDeUso(e.message.usage, true);
      if (tokens) mensajes.set(e.message.id, tokens);
    }
  } catch { /* Si se borró la conversación, no hay total que mostrar. */ }
  finally { flujo.destroy(); }
  let total: Tokens | undefined;
  for (const uso of mensajes.values()) total = sumarTokens(total, uso);
  return total;
}
