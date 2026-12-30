/**
 * La voz de Geepy: Kokoro en el procesador, abierto mientras se conversa. Abrirlo tarda unos 2 s y cada frase, menos de
 * uno; por eso no se abre en cada frase como en los videos (voz-latina.ts). Se cierra solo tras un rato sin hablar.
 */
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { argsPython } from "./proceso";
import { PYTHON_VOZ, RAIZ_REPO } from "./rutas";
import { KOKORO } from "./voces-kokoro";
import { MODELO_KOKORO, VOCES_KOKORO } from "./voz-latina";

const REPOSO_MS = 3 * 60_000;
const TOPE_FRASE_MS = 30_000;
/** Cómo pronuncia cada voz, según su primera letra. */
const PRONUNCIA: Record<string, string> = { e: "es-419", a: "en-us", b: "en-gb" };

interface Espera { ok: (wav: Buffer) => void; mal: (e: Error) => void; reloj: NodeJS.Timeout }
interface Motor { hijo: ChildProcessWithoutNullStreams; fila: Espera[]; reposo?: NodeJS.Timeout }
// En desarrollo el módulo se recarga al guardar: el proceso abierto se conserva.
const g = globalThis as { __vozGeepy?: Motor };

function cerrar(m: Motor, motivo: string) {
  if (g.__vozGeepy === m) g.__vozGeepy = undefined;
  clearTimeout(m.reposo);
  for (const e of m.fila.splice(0)) { clearTimeout(e.reloj); e.mal(new Error(motivo)); }
  m.hijo.kill();
}

function abrir(): Motor {
  if (!existsSync(MODELO_KOKORO) || !existsSync(VOCES_KOKORO)) throw new Error("Las voces de Geeper todavía no están en esta computadora: se bajan la primera vez que se usa una.");
  const hijo = spawn(PYTHON_VOZ, argsPython(PYTHON_VOZ, ["-I", path.join(RAIZ_REPO, "py", "voz_latina.py"), "--seguir", MODELO_KOKORO, VOCES_KOKORO]), { windowsHide: true });
  const m: Motor = { hijo, fila: [] };
  const falla = () => cerrar(m, "La voz de Geepy se cerró. Vuelve a intentarlo.");
  hijo.on("error", falla);
  hijo.on("exit", falla);
  hijo.stdin.on("error", () => {});
  hijo.stderr.resume();
  // Contesta en orden, una línea por frase.
  createInterface({ input: hijo.stdout }).on("line", (linea) => {
    const e = m.fila.shift();
    if (!e) return;
    clearTimeout(e.reloj);
    try {
      const r = JSON.parse(linea) as { wav?: string; error?: string };
      if (r.wav) e.ok(Buffer.from(r.wav, "base64"));
      else e.mal(new Error(r.error ?? "No se pudo decir esa frase."));
    } catch {
      e.mal(new Error("No se pudo decir esa frase."));
    }
  });
  return m;
}

/** Una frase con una voz de Geeper, en WAV. */
export function decirFrase(texto: string, voz: string): Promise<Buffer> {
  const lang = PRONUNCIA[voz.charAt(0)];
  if (!lang || !Object.values(KOKORO).flat().some((k) => k.voz === voz)) return Promise.reject(new Error("Esa voz no sirve para conversar."));
  return new Promise((ok, mal) => {
    const m = (g.__vozGeepy ??= abrir());
    m.fila.push({ ok, mal, reloj: setTimeout(() => cerrar(m, "La voz tardó demasiado."), TOPE_FRASE_MS) });
    m.hijo.stdin.write(`${JSON.stringify({ texto, voz, lang })}\n`);
    clearTimeout(m.reposo);
    m.reposo = setTimeout(() => cerrar(m, "En reposo."), REPOSO_MS);
    m.reposo.unref();
  });
}
