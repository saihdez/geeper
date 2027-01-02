/**
 * Whisper abierto mientras se conversa (whisper-server, del mismo whisper.cpp que ya usa el dictado): abrirlo en cada frase
 * tardaba de 5 a 7 s; abierto, ~1,2 s. Sólo procesador, sólo en esta PC, y se cierra solo tras un rato sin hablar. Donde no
 * viene el programa (los instaladores traen sólo whisper-cli) devuelve null y el dictado sigue como siempre.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import { createServer, type AddressInfo } from "node:net";
import path from "node:path";
import { asegurarVad, hilosWhisper, limpiarGlosario, rutaModeloWhisper, rutaWhisperCli } from "./whisper";

const REPOSO_MS = 3 * 60_000;
const ABRIR_MS = 15_000;
const TOPE_MS = 60_000;
const SETPRIV = "/usr/bin/setpriv";

interface Oido { hijo: ChildProcess; modelo: string; url: string; listo: Promise<void>; reposo?: NodeJS.Timeout }
// En desarrollo el módulo se recarga al guardar: el proceso abierto se conserva.
const g = globalThis as { __oidoGeepy?: Oido };

const programa = () => path.join(path.dirname(rutaWhisperCli()), "whisper-server");

function cerrar(o: Oido) {
  if (g.__oidoGeepy === o) g.__oidoGeepy = undefined;
  clearTimeout(o.reposo);
  o.hijo.kill();
}

const puertoLibre = () => new Promise<number>((ok, mal) => {
  const s = createServer();
  s.once("error", mal);
  s.listen(0, "127.0.0.1", () => { const { port } = s.address() as AddressInfo; s.close(() => ok(port)); });
});

async function abrir(modelo: string): Promise<Oido> {
  const [puerto, vad] = await Promise.all([puertoLibre(), asegurarVad()]);
  const args = ["-m", rutaModeloWhisper(modelo), "--host", "127.0.0.1", "--port", String(puerto), "-t", String(hilosWhisper()), "-ng", "-sns", "--vad", "--vad-model", vad];
  // Si Geeper se cierra de golpe, en Linux el sistema lo cierra también: ocupa cerca de 1 GB.
  const orden: [string, string[]] = process.platform === "linux" && existsSync(SETPRIV) ? [SETPRIV, ["--pdeathsig", "TERM", programa(), ...args]] : [programa(), args];
  const hijo = spawn(...orden, { stdio: "ignore", windowsHide: true });
  const url = `http://127.0.0.1:${puerto}`;
  const o: Oido = { hijo, modelo, url, listo: Promise.resolve() };
  let murio = false;
  hijo.once("error", () => { murio = true; cerrar(o); });
  hijo.once("exit", () => { murio = true; cerrar(o); });
  o.listo = (async () => {
    for (const limite = Date.now() + ABRIR_MS; Date.now() < limite && !murio; await new Promise((ok) => setTimeout(ok, 100))) {
      if (await fetch(url, { signal: AbortSignal.timeout(1000) }).then((r) => r.ok, () => false)) return;
    }
    cerrar(o);
    throw new Error("whisper-server no abrió");
  })();
  o.listo.catch(() => {});
  return o;
}

/** Una frase en WAV de 16 kHz, escrita; null si aquí no se puede y hay que usar whisper-cli. Quien llama hace una a la vez. */
export async function oirRapido(wav: string, op: { modelo: string; idioma: string; glosario?: string; signal?: AbortSignal }): Promise<string | null> {
  if (!existsSync(programa())) return null;
  let o = g.__oidoGeepy;
  try {
    if (o && o.modelo !== op.modelo) { cerrar(o); o = undefined; }
    o ??= g.__oidoGeepy = await abrir(op.modelo);
    clearTimeout(o.reposo);
    await o.listo;
    const f = new FormData();
    f.append("file", new Blob([await fs.readFile(wav)]), "voz.wav");
    f.append("response_format", "json");
    f.append("language", op.idioma);
    const glosario = limpiarGlosario(op.glosario);
    if (glosario) f.append("prompt", glosario);
    const tope = AbortSignal.timeout(TOPE_MS);
    const r = await fetch(`${o.url}/inference`, { method: "POST", body: f, signal: op.signal ? AbortSignal.any([op.signal, tope]) : tope });
    const { text } = (await r.json()) as { text?: string };
    if (!r.ok || typeof text !== "string") throw new Error("whisper-server no respondió bien");
    return text.replace(/\s+/g, " ").trim();
  } catch (e) {
    if (op.signal?.aborted) throw e;
    if (o) cerrar(o);
    return null;
  } finally {
    const abierto = g.__oidoGeepy;
    if (abierto) {
      clearTimeout(abierto.reposo);
      abierto.reposo = setTimeout(() => cerrar(abierto), REPOSO_MS);
      abierto.reposo.unref();
    }
  }
}
